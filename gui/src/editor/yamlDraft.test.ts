import { describe, expect, it } from "bun:test"
import { requestYaml, type Open } from "../app/useWorkspace"
import { folderYaml } from "../folders/useFolders"
import { parseFolderFields } from "../../../src/folderFields"
import { lang } from "../../../src/lang"

const FILE = "# mine\nname: A\nmethod: GET\nurl: https://a.test\n"
const open = (change: Partial<Open> = {}): Open => {
  const request = lang.parseRequest("a", FILE)
  return { request, draft: request, version: "1", text: FILE, ...change }
}

describe("requestYaml", () => {
  it("shows the file, or the unsaved changes of the form", () => {
    const file = open()
    expect(requestYaml.text(file)).toBe(FILE)
    const draft = { ...file.request, url: "https://b.test" }
    expect(requestYaml.text({ ...file, draft })).toContain(
      "url: https://b.test",
    )
  })

  it("changes the draft with valid text, and keeps the text", () => {
    const file = open()
    const text = FILE.replace("GET", "POST")
    const typed = { ...file, ...requestYaml.type(file, text) }
    expect(typed.draft.method).toBe("POST")
    expect(requestYaml.text(typed)).toBe(text)
    expect(requestYaml.isDirty(typed)).toBe(true)
  })

  it("counts a comment as a change, and its removal as none", () => {
    const file = open()
    const typed = { ...file, ...requestYaml.type(file, `${FILE}# more\n`) }
    expect(requestYaml.isDirty(typed)).toBe(true)
    expect(
      requestYaml.isDirty({ ...typed, ...requestYaml.type(typed, FILE) }),
    ).toBe(false)
    // Also after the form is back.
    const form = { ...typed, ...requestYaml.show(typed, false) }
    expect(requestYaml.text(form)).toEndWith("# more\n")
  })

  it("keeps the last valid draft while there is a problem", () => {
    const file = open()
    const typed = {
      ...file,
      ...requestYaml.type(file, FILE.replace("GET", "GOT")),
    }
    expect(typed.draft).toBe(file.draft)
    expect(typed.yaml?.problem).toBe(
      'Line 3: invalid method "GOT", expected one of GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS',
    )
    expect(requestYaml.show(typed, false)).toEqual({
      inYaml: false,
      yaml: undefined,
    })
  })

  it("says what is wrong with a draft of the form", () => {
    const file = open()
    const draft = {
      ...file.draft,
      assertions: [{ expression: "nothing", operator: "exists" as const }],
    }
    expect(requestYaml.show({ ...file, draft }, true).yaml?.problem).toContain(
      "assert[0].expression",
    )
  })

  it("takes the place that a move wrote, and keeps unsaved changes", () => {
    const text = FILE.replace("method", "seq: 2\nmethod")
    const file = { request: lang.parseRequest("a", text), version: "2", text }
    const clean = requestYaml.placed(open(), "1", file)
    expect(clean).toMatchObject({ text, version: "2" })
    expect(requestYaml.isDirty(clean)).toBe(false)

    const { request } = open()
    const form = open({ draft: { ...request, url: "/b" } })
    const { draft } = requestYaml.placed(form, "1", file)
    expect(draft).toMatchObject({ url: "/b", seq: 2 })
    // Without the change, nothing is left to save.
    expect(
      requestYaml.isDirty({
        ...file,
        draft: { ...draft, url: request.url },
      }),
    ).toBe(false)

    const typed = open(requestYaml.type(open(), `${FILE}# more\n`))
    expect(requestYaml.text(requestYaml.placed(typed, "1", file))).toBe(
      `${text}# more\n`,
    )
    // Another app changed the file, so the next save has to ask.
    expect(requestYaml.placed(form, "0", file)).toBe(form)
  })

  it.each([
    ["meta:\n  name: A\n", true],
    // The line for its place would break such a text.
    ["meta: { name: A }\n", false],
    ["meta:\n  name: |-\n    A\n", false],
  ])("keeps what was typed in %j after a move", (typed, isPlaced) => {
    const fileOf = (text: string, version: string) => ({
      folder: parseFolderFields("a", text),
      version,
      text,
    })
    const before = fileOf("meta:\n  name: A\n", "1")
    const file = { ...before, draft: before.folder }
    const open = {
      ...file,
      ...folderYaml.type(file, `${typed}# more\ndescription: Mine\n`),
    }
    const moved = folderYaml.placed(
      open,
      "1",
      fileOf("meta:\n  name: A\n  seq: 2\n", "2"),
    )
    expect(moved.draft).toMatchObject({
      name: "A",
      seq: isPlaced ? 2 : undefined,
      description: "Mine",
    })
    expect(moved.yaml?.problem).toBeUndefined()
    expect(folderYaml.text(moved)).toContain("# more")
    expect(parseFolderFields("a", folderYaml.text(moved))).toEqual(moved.draft)
  })
})
