import { expect, it } from "bun:test"
import type { SendResult } from "../backend/noodle"
import type { TimelineEntry } from "../../../src/schema"
import { entryResults, resultItems } from "./Results"

type Execution = NonNullable<SendResult["execution"]>
/** Only the fields that the list reads. */
const items = (execution: unknown) => resultItems(execution as Execution)

it("lists nothing without checks", () => {
  expect(resultItems()).toEqual([])
  expect(items({ assertions: { evaluated: true, results: [] } })).toEqual([])
})

it("tells apart what passed, failed, and never ran", () => {
  const assertion = { expression: "status", operator: "equals", expected: 200 }
  expect(
    items({
      captures: { evaluated: false, results: [] },
      assertions: {
        evaluated: true,
        results: [
          { ...assertion, passed: true, message: "not shown" },
          { ...assertion, passed: false, message: "got 404" },
          { expression: "body.id", operator: "exists", passed: true },
        ],
      },
    }),
  ).toEqual([
    { name: "Captures" },
    { passed: true, name: "status equals 200", detail: undefined },
    { passed: false, name: "status equals 200", detail: "got 404" },
    { passed: true, name: "body.id exists ", detail: undefined },
  ])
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
    [true, undefined],
    [false, "vault is locked"],
    [undefined, "Cancelled"],
  ])
})

it("shows the errors of test scripts once", () => {
  const error = { message: "x is not defined" }
  const tests = { evaluated: true, results: [], error }
  const line = { passed: false, name: "Test script", detail: error.message }
  expect(items({ tests })).toEqual([line])
  expect(items({ tests: { ...tests, errors: [error, error] } })).toEqual([
    line,
    line,
  ])
})

it("says that a check failed when the history does not save which one", () => {
  const passed = { expression: "status", operator: "equals", passed: true }
  const entry = (fields: unknown) => entryResults(fields as TimelineEntry)
  const assertions = { evaluated: true, results: [passed] }
  expect(entry({ assertions })).toHaveLength(1)
  expect(entry({ assertions, captureFailed: true }).at(-1)!.passed).toBe(false)
  // A failure with a name is enough.
  const failed = { ...passed, passed: false }
  expect(
    entry({
      assertions: { evaluated: true, results: [failed] },
      captureFailed: true,
    }),
  ).toHaveLength(1)
})
