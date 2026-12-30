import { expect, it } from "bun:test"
import type { SendResult } from "../backend/noodle"
import type { TimelineEntry } from "../../../src/schema"
import { entryResults, failuresOf, resultGroups } from "./Results"

type Execution = NonNullable<SendResult["execution"]>
/** Only the fields that the list reads. */
const groups = (execution: unknown) => resultGroups(execution as Execution)
const items = (execution: unknown) =>
  groups(execution).flatMap((group) => group.items)

it("lists nothing without checks", () => {
  expect(resultGroups()).toEqual([])
  expect(items({ assertions: { evaluated: true, results: [] } })).toEqual([])
})

it("puts what failed first, with the value that came back", () => {
  const status = { expression: "status", operator: "equals", expected: 200 }
  const missing = 'Expression "body.id" is missing'
  expect(
    groups({
      captures: { evaluated: false, results: [] },
      assertions: {
        evaluated: true,
        results: [
          { ...status, actual: 200, passed: true, message: "not shown" },
          { ...status, actual: "200", passed: false, message: "not shown" },
          {
            expression: "body.id",
            operator: "exists",
            passed: false,
            message: missing,
          },
        ],
      },
    }),
  ).toMatchObject([
    {
      title: "Assertions",
      items: [
        { passed: false, name: "status", operand: "200", value: '"200"' },
        { passed: false, name: "body.id", detail: "Not in the response" },
        { passed: true, name: "status", value: "200", detail: undefined },
      ],
    },
    { title: "Captures", items: [{ name: "Not run" }] },
  ])
})

it("says why an expression could not be checked", () => {
  const match = { expression: "body.id", operator: "matches", expected: "(" }
  const failed = (message: string) => ({ ...match, actual: "a", message })
  const results = [
    { ...failed("Invalid regular expression"), passed: false },
    { ...failed("Regex did not match"), passed: false },
  ]
  expect(
    items({ assertions: { evaluated: true, results } }).map((it) => it.detail),
  ).toEqual(["Invalid regular expression", undefined])
})

it("shows what scripts and tests wrote, and the line of an error", () => {
  const log = { level: "log", message: "hello" }
  const error = { message: "x is not defined", line: 3 }
  const script = { phase: "pre", scope: "folder", source: { scopeId: "users" } }
  const [tests, scripts] = groups({
    tests: { evaluated: true, results: [], logs: [log] },
    scripts: {
      evaluated: true,
      results: [{ ...script, success: false, error, logs: [log] }],
    },
  })
  expect(tests).toEqual({ title: "Tests", items: [], logs: [log] as never })
  expect(scripts!.items[0]).toMatchObject({
    name: "Before the request (users)",
    detail: "x is not defined (line 3)",
    logs: [log],
  })
})

it("fails a script whose variables could not be saved", () => {
  const script = { phase: "post", scope: "request", success: true }
  const failed = { status: "failed", error: { message: "vault is locked" } }
  expect(
    items({
      scripts: {
        evaluated: true,
        results: [
          { ...script, persistence: [{ status: "saved" }] },
          { ...script, persistence: [failed] },
          { ...script, success: false, cancelled: true },
        ],
      },
    }).map(({ passed, detail }) => [passed, detail]),
  ).toEqual([
    [false, "vault is locked"],
    [undefined, "Cancelled"],
    [true, undefined],
  ])
})

it("shows the errors of test scripts once", () => {
  const error = { message: "x is not defined" }
  const tests = { evaluated: true, results: [], error }
  const line = {
    passed: false,
    origin: { tab: "tests" as const },
    name: "Test script",
    detail: error.message,
  }
  expect(items({ tests })).toEqual([line])
  expect(items({ tests: { ...tests, errors: [error, error] } })).toEqual([
    line,
    line,
  ])
})

it("says that a check failed when the history does not save which one", () => {
  const passed = { expression: "status", operator: "equals", passed: true }
  const failures = (fields: unknown) =>
    entryResults(fields as TimelineEntry).flatMap(({ title, items }) =>
      items.some((item) => item.passed === false) ? [title] : [],
    )
  const assertions = { evaluated: true, results: [passed] }
  expect(failures({ assertions })).toEqual([])
  expect(failures({ assertions, captureFailed: true })).toEqual(["Captures"])
  const old = { assertions, ok: false, response: { status: 200 } }
  expect(failures(old)).toEqual(["Not saved"])
  // Another failure does not hide it.
  const failed = { evaluated: true, results: [{ ...passed, passed: false }] }
  expect(failures({ assertions: failed, captureFailed: true })).toEqual([
    "Assertions",
    "Captures",
  ])
  expect(failures({ ...old, assertions: failed })).toEqual(["Assertions"])
})

it("knows where each failure is written", () => {
  const source = { scope: "folder", scopeId: "users", kind: "inline" }
  const check = { expression: "status", operator: "equals", expected: 201 }
  expect(
    failuresOf(
      groups({
        assertions: {
          evaluated: true,
          results: [
            { ...check, passed: false, actual: 200 },
            { ...check, passed: true },
          ],
        },
        tests: {
          evaluated: true,
          logs: [],
          results: [{ name: "has a name", passed: false, source }],
        },
      }),
    ).map(({ text, origin }) => [text, origin.tab, origin.source?.scopeId]),
  ).toEqual([
    ["status equals 201", "assertions", undefined],
    ["has a name", "tests", "users"],
  ])
})
