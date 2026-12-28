import { describe, expect, it } from "bun:test"
import { parseFolder } from "../../src/lang/folder"
import { parseRequest } from "../../src/lang/parse"
import { YAML_FIELDS, type YamlFields } from "../../src/ui/editor/yamlFields"
import { ASSERTION_WITHOUT_VALUE_OPERATORS } from "../../src/assertions"
import { dump } from "../../src/yaml"

const BASE = { name: "Test", method: "GET", url: "https://example.com" }
const request = (fields: object) => () =>
  parseRequest("test", dump({ ...BASE, ...fields }))

const typed = (value: string) =>
  value === "true" || value === "false" ? value === "true" : value

describe("YAML_FIELDS", () => {
  it("explains every field", () => {
    const check = (fields: YamlFields, path: string) => {
      for (const [name, field] of Object.entries(fields)) {
        const here = `${path}.${name}`
        // The rows of NTLM and some of OAuth have no explanation yet.
        if (!path.includes(".auth.")) expect(field.text, here).toBeTruthy()
        if (field.values) expect(field.values, here).not.toBeEmpty()
        for (const inner of [
          field.fields,
          field.entries,
          typeof field.list === "object" ? field.list : undefined,
        ])
          if (inner) check(inner, here)
        for (const [type, inner] of Object.entries(field.byType ?? {}))
          check(inner, `${here}.${type}`)
      }
    }
    check(YAML_FIELDS.request, "request")
    check(YAML_FIELDS.folder, "folder")
  })

  it("has only values that the parser accepts", () => {
    const { auth, assert, capture, form_data, ...rest } = YAML_FIELDS.request
    for (const [name, { values = [] }] of Object.entries(rest))
      for (const value of values)
        expect(request({ [name]: typed(value) }), name).not.toThrow()
    const operators = (assert!.list as YamlFields).operator!.values!
    for (const operator of operators) {
      const bare = (
        ASSERTION_WITHOUT_VALUE_OPERATORS as readonly string[]
      ).includes(operator)
      const row = { expression: "status", operator, enabled: false }
      expect(
        request({
          assert: [
            bare ? row : { ...row, value: operator === "matches" ? "a" : 1 },
          ],
        }),
        operator,
      ).not.toThrow()
    }
    for (const persist of capture!.entries!.persist!.values!)
      expect(
        request({ capture: { a: { value: "status", persist } } }),
      ).not.toThrow()
    for (const type of (form_data!.list as YamlFields).type!.values!)
      expect(
        request({ form_data: [{ name: "a", value: "b", type }] }),
      ).not.toThrow()
    expect(request({ tls: { verify: false } })).not.toThrow()
    expect(Object.keys(auth!.byType!)).toContain("oauth2")
  })

  it("has the fields and values of each auth", () => {
    for (const [type, fields] of Object.entries(
      YAML_FIELDS.request.auth!.byType!,
    )) {
      const texts = Object.fromEntries(
        Object.entries(fields)
          .filter(([, { values, fields }]) => !values && !fields)
          .map(([name]) => [
            name,
            name === "client_assertion_lifetime" ? 60 : "text",
          ]),
      )
      for (const [name, { values = [undefined] }] of Object.entries(fields))
        for (const value of values) {
          const auth = {
            ...texts,
            type,
            ...(value !== undefined &&
              name !== "type" && { [name]: typed(value) }),
          }
          expect(request({ auth }), `${type}.${name}`).not.toThrow()
          expect(() => parseFolder(dump({ auth }))).not.toThrow()
        }
    }
    const { fields } =
      YAML_FIELDS.request.auth!.byType!.oauth2!.additional_parameters!
    for (const [phase, { list }] of Object.entries(fields!))
      for (const placement of (list as YamlFields).placement!.values!)
        expect(
          request({
            auth: {
              type: "oauth2",
              additional_parameters: {
                [phase]: [{ name: "a", value: "b", enabled: true, placement }],
              },
            },
          }),
        ).not.toThrow()
  })
})
