import { EditorState } from "@codemirror/state"
import { CompletionContext } from "@codemirror/autocomplete"
import { expect, it } from "bun:test"
import { createResponseExpressionCompleter } from "../../../src/response"
import type { ResponseAssertion } from "../../../src/schema"
import {
  assertionProblem,
  assertionsToRows,
  captureProblem,
  capturesToRows,
  completeExpression,
  rowsToAssertions,
  rowsToCaptures,
} from "./checks"

it("keeps assertions as they are in the file", () => {
  const assertions: ResponseAssertion[] = [
    { expression: "status", operator: "equals", value: 200 },
    { expression: "body.code", operator: "equals", value: "200" },
    { expression: "body.name", operator: "equals", value: "" },
    // The field has one line, so it shows these line breaks as \n.
    { expression: "body.text", operator: "equals", value: "one\n\ttwo" },
    { expression: "body.next", operator: "equals", value: null },
    { expression: "body.tags", operator: "contains", value: ["a"] },
    { expression: "body.id", operator: "exists", enabled: false },
  ]
  const rows = assertionsToRows(assertions)
  expect(rowsToAssertions(rows)).toEqual(assertions)
  expect(rows.filter(({ value }) => /[\r\n]/.test(value))).toEqual([])
  expect(rowsToAssertions([])).toBeUndefined()
})

it("drops the value of an operator that has none", () => {
  const row = { name: "body", value: "1", enabled: true, choice: "isArray" }
  expect(rowsToAssertions([row])).toEqual([
    { expression: "body", operator: "isArray" },
  ])
})

it("keeps captures as they are in the file", () => {
  const captures = {
    token: { value: "body.token", enabled: true, persist: "secret" },
    id: { value: "body.id", enabled: false },
  } as const
  expect(rowsToCaptures(capturesToRows(captures))).toEqual(captures)
  expect(rowsToCaptures([])).toBeUndefined()
})

it("says what noodle would not accept", () => {
  const row = { name: "status", value: "200", enabled: true, choice: "gt" }
  expect(assertionProblem(row)).toBeUndefined()
  expect(assertionProblem({ ...row, name: "code" })).toContain("Invalid")
  expect(assertionProblem({ ...row, value: "many" })).toContain("numeric")
  expect(
    assertionProblem({ ...row, value: "", choice: "exists" }),
  ).toBeUndefined()

  const capture = { name: "id", value: "body.id", enabled: true }
  expect(captureProblem(capture)).toBeUndefined()
  expect(captureProblem({ ...capture, name: "my id" })).toContain("variable")
  expect(captureProblem({ ...capture, value: "" })).toContain("Invalid")
})

it("completes an expression, but not a finished one", () => {
  const complete = completeExpression(
    createResponseExpressionCompleter({ headers: {}, body: '{"id":1}' }),
  )
  const labels = (doc: string, explicit = false) => {
    const state = EditorState.create({ doc })
    const found = complete(new CompletionContext(state, doc.length, explicit))
    return (found as { options: { label: string }[] } | null)?.options.map(
      ({ label }) => label,
    )
  }
  expect(labels("sta")).toEqual(["status"])
  expect(labels("body.")).toEqual(["id"])
  expect(labels("body")).toBeUndefined()
  expect(labels("")).toBeUndefined()
  expect(labels("", true)).toContain("status")
})
