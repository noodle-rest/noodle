import { describe, expect, it } from "bun:test"
import { requestYaml, type Open } from "../app/useWorkspace"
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
})
