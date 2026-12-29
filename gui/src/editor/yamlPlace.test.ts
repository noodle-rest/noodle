import { describe, expect, it } from "bun:test"
import { YAML_FIELDS } from "../../../src/ui/editor/yamlFields"
import { lang } from "../../../src/lang"
import {
  fieldsAt,
  variableText,
  writtenPath,
  yamlPlace,
  yamlValue,
} from "./yamlPlace"

/** The place of the "|" in a text; in a block header, the text uses ">". */
const at = (marked: string) => {
  const cursor = marked.indexOf("|")
  return yamlPlace(marked.replace("|", ""), cursor)
}
const names = (marked: string) => {
  const place = at(marked)
  const fields = place && fieldsAt(YAML_FIELDS.request, place)
  return fields && Object.keys(fields)
}

describe("yamlPlace", () => {
  it("finds names and values at the top", () => {
    expect(at("name: a\nme|\nurl: b")).toMatchObject({
      path: [],
      from: 8,
      typed: "me",
    })
    expect(at("name: a\nmethod: PO|")).toMatchObject({
      path: [],
      field: "method",
      from: 16,
      typed: "PO",
    })
    expect(at("method:|")).toBeNull()
    expect(at('method: "PO|"')).toMatchObject({ from: 9, typed: "PO" })
  })

  it("knows the fields beside the cursor, also those after it", () => {
    const place = at("auth:\n  type: oauth2\n  |\n  scope: a\nbody: b")!
    expect(place.path).toEqual(["auth"])
    expect([...place.beside]).toEqual([
      ["type", "oauth2"],
      ["scope", "a"],
    ])
  })

  it("offers the fields of the type of auth", () => {
    expect(names("auth:\n  |")).toEqual(["type"])
    expect(names("auth:\n  type: basic\n  |")).toEqual(["type", "user", "pass"])
    expect(names("auth:\n  type: oauth2\n  |")).toContain("grant_type")
    expect(
      names(
        "auth:\n  type: oauth2\n  additional_parameters:\n    token:\n      - |",
      ),
    ).toEqual(["name", "value", "enabled", "placement"])
  })

  it("reads lists at both indentations", () => {
    const fields = ["expression", "operator", "value", "enabled"]
    expect(names("assert:\n  - |")).toEqual(fields)
    expect(names("assert:\n- expression: status\n  |")).toEqual(fields)
    expect(names("assert:\n- expression: status\n|")).toContain("method")
    const second = at("assert:\n  - operator: gt\n  - expression: a\n    |")!
    expect([...second.beside.keys()]).toEqual(["expression"])
  })

  it("offers nothing for a name of its own, and the fields inside of it", () => {
    expect(names("headers:\n  Acc|")).toBeUndefined()
    expect(names("headers:\n  Accept:\n    |")).toEqual(["value", "enabled"])
    expect(names("capture:\n  token:\n    |")).toEqual([
      "value",
      "persist",
      "enabled",
    ])
  })

  it("reads fields in one line", () => {
    expect(names("headers:\n  Accept: { value: a, |")).toEqual([
      "value",
      "enabled",
    ])
    expect(at("headers:\n  Accept: { value: a, enabled: f|")).toMatchObject({
      path: ["headers", "Accept"],
      field: "enabled",
      typed: "f",
    })
  })

  it("leaves texts of many lines and comments alone", () => {
    expect(at("body: >-\n  method: |\nurl: a")).toBeNull()
    expect(at("scripts:\n  pre: >\n    a\n\n    b|")).toBeNull()
    expect(at("# method: |")).toBeNull()
    expect(at("url: a # met|")).toBeNull()
    expect(at('url: "a" # met|')).toBeNull()
    expect(at('file_path: "/a #2/|"')).toMatchObject({ typed: "/a #2/" })
    expect(names("body: >-\n  text\n|")).toContain("auth")
    expect(at("scripts:\n  pre: >\n    a\n  po|")).toMatchObject({
      path: ["scripts"],
      typed: "po",
    })
  })
})

it("keeps the variables only where noodle replaces them", () => {
  const text = [
    "name: $a",
    "url: $a",
    "headers:",
    "  X: $a",
    "body: $a",
    "scripts:",
    "  pre: $a",
  ].join("\n")
  const kept = (kind: "names" | "generated") =>
    variableText(text, YAML_FIELDS.request, kind)
      .split("\n")
      .flatMap((line, index) => (line.includes("$") ? [index] : []))
  expect(kept("names")).toEqual([1, 3])
  expect(kept("generated")).toEqual([4])
  expect(variableText(text, YAML_FIELDS.request, "names")).toHaveLength(
    text.length,
  )
})

describe("the value at the cursor", () => {
  const valueAt = (marked: string) => {
    const { written, value } = yamlValue(marked.replace("|", ""), at(marked)!)
    return [written, value]
  }

  it("ends at its quote, a comment, or the next field of the line", () => {
    expect(valueAt("file_path: /a b|c  # it")).toEqual(["/a bc", "/a bc"])
    expect(valueAt("file_path: /a,|b\nname: c")).toEqual(["/a,b", "/a,b"])
    expect(valueAt('file_path: "/a|\\"b" # it')).toEqual(['/a\\"b', '/a"b'])
    expect(valueAt("file_path: '/it''s|' # it")).toEqual(["/it''s", "/it's"])
    expect(
      valueAt("auth: { type: oauth1, private_key_file: /a|b, realm: c }"),
    ).toEqual(["/ab", "/ab"])
  })

  it("is read as it was written", () => {
    const path = 'C:\\new\\a "b"\tc\n\u0001/'
    const text = `file_path: "${writtenPath(path, '"')}`
    expect(yamlValue(text, yamlPlace(text, text.length)!).value).toBe(path)
  })

  it("is written so that the file has the same path", () => {
    expect(writtenPath("/tmp/a - b.pdf")).toBe("/tmp/a - b.pdf")
    expect(writtenPath("./login.js")).toBe("./login.js")
    for (const path of [
      "/tmp/report #2.pdf",
      "@/a.bin",
      '/tmp/it\'s: "x"',
      "C:\\new\\a.bin",
      "/tmp/a, b}",
    ])
      for (const quote of [undefined, "'", '"']) {
        const value = `${quote ?? ""}${writtenPath(path, quote)}${quote ?? ""}`
        const text = `name: a\nmethod: POST\nurl: b\nbody_type: binary\nfile_path: ${value}\n`
        expect(lang.parseRequest("a", text).filePath).toBe(path)
      }
  })
})

it("ignores what is not a value", () => {
  // The comment beside the field.
  expect(names("auth:\n  type: basic # it\n  |")).toContain("pass")
  expect(names('auth:\n  type: "basic" # it\n  |')).toContain("pass")

  const kept = (text: string, kind: "names" | "generated" = "names") =>
    variableText(text, YAML_FIELDS.request, kind).match(/\$\w+/g) ?? []
  expect(
    kept("headers:\n  # $a\n  $b: $c # $d\n  E:\n    value: '$f # $g'"),
  ).toEqual(["$c", "$f", "$g"])
  expect(
    kept("params:\n  - name: $a\n    value: $b\n  - { name: $c }"),
  ).toEqual(["$a", "$b", "$c"])
  expect(
    kept("assert:\n  - expression: body.$a\n    value: $b\n  - value: $c"),
  ).toEqual(["$b", "$c"])
  // The text of a body has no comments.
  expect(
    kept("body: |-\n  # $a\n\n  $b: 1 # $c\nurl: $d", "generated"),
  ).toEqual(["$a", "$b", "$c"])
})

it("reads long lines of spaces fast", () => {
  const start = performance.now()
  yamlPlace(`body: first\n  second${" ".repeat(100_000)}`, 3)
  expect(performance.now() - start).toBeLessThan(500)
})
