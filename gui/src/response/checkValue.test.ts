import { json } from "@codemirror/lang-json"
import { EditorState } from "@codemirror/state"
import { describe, expect, it } from "bun:test"
import { parseResponseExpression } from "../../../src/response"
import { replaceVariableReferences } from "../../../src/variableReference"
import { parseVisualBody } from "../../../src/ui/responseVisual"
import {
  checkedValue,
  checksOf,
  freeName,
  jsonPathOf,
  valueAt,
  valueOfRow,
} from "./checkValue"
import { queryParsedResponseBody } from "../../../src/ui/responseQuery"
import { visualRows } from "./visualRows"

const TEXT = `{
  "total": 40,
  "users": [
    {
      "id": 1,
      "full-name": "Ada, $5"
    },
    null
  ],
  "a b": true
}`
const state = EditorState.create({ doc: TEXT, extensions: json() })
const at = (part: string) => valueAt(state, TEXT.indexOf(part))

describe("valueAt", () => {
  it("finds a value from its name, itself, and the space around it", () => {
    const total = {
      expression: "body.total",
      name: "total",
      type: "number",
      value: 40,
    } as const
    expect(at('"total"')).toEqual(total)
    expect(at("40")).toEqual(total)
    expect(at('  "total"')).toEqual(total)
    expect(at(',\n  "users"')).toEqual(total)
  })
  it("finds what is in a list, and objects and lists themselves", () => {
    expect(at('"Ada')).toEqual({
      expression: "body.users[0].full-name",
      name: "full_name",
      type: "string",
      value: "Ada, $5",
    })
    expect(at("null")).toMatchObject({
      expression: "body.users[1]",
      type: "null",
    })
    expect(at("{\n      ")).toMatchObject({
      expression: "body.users[0]",
      type: "object",
    })
    expect(at('"users"')).toMatchObject({
      expression: "body.users",
      type: "array",
    })
    expect(valueAt(state, 0)).toMatchObject({
      expression: "body",
      name: "value",
    })
  })
  it("has none for a name that an expression cannot have", () =>
    expect(at('"a b"')).toBeUndefined())
  it("gives the rows of Visual the same paths", () => {
    const parsed = parseVisualBody(TEXT)
    if (parsed.kind !== "success") throw new Error("not parsed")
    const ids = new Set(Array.from({ length: 20 }, (_, id) => id))
    const { rows } = visualRows(parsed.root, ids, "", new Map())
    expect(rows.map((_, row) => valueOfRow(rows, row)?.expression)).toEqual([
      "body",
      "body.total",
      "body.users",
      "body.users[0]",
      "body.users[0].id",
      "body.users[0].full-name",
      "body.users[1]",
      undefined,
    ])
    for (const [row] of rows.entries()) {
      const { expression } = valueOfRow(rows, row) ?? {}
      if (expression) parseResponseExpression(expression)
    }
  })
})

describe("checksOf", () => {
  it("keeps a dollar sign as it is, and asks nothing of a list but its type", () => {
    const { equals } = checksOf(at('"Ada')!)
    expect(equals!.label).toBe('equals "Ada, $5"')
    const { value } = equals!.check as { value: string }
    expect(
      replaceVariableReferences(value, () => {
        throw new Error("no variable")
      }),
    ).toBe("Ada, $5")
    expect(checksOf(at('"users"')!)).toEqual({
      exists: {
        label: "exists",
        check: { expression: "body.users", operator: "exists" },
      },
      type: {
        label: "is an array",
        check: { expression: "body.users", operator: "isArray" },
      },
    })
  })
  it("names a variable that is not in use", () =>
    expect(freeName("id", { id: 1, id_2: 1 })).toBe("id_3"))
})

it("offers no equal value for a number that JSON cannot write", () => {
  const { equals, exists } = checksOf(checkedValue(["n"], "1e999")!)
  expect(equals).toBeUndefined()
  expect(exists.label).toBe("exists")
})

it("writes the path of a value for the filter", () => {
  const value = { list: [{ "a-b": { c_d: 1 } }] }
  const names = ["list", 0, "a-b", "c_d"]
  const path = jsonPathOf(checkedValue(names, "1")!.expression)
  expect(path).toBe("$.list[0]['a-b'].c_d")
  expect(queryParsedResponseBody(value, path)).toMatchObject({ matchCount: 1 })
  expect(jsonPathOf("body")).toBe("$")
})
