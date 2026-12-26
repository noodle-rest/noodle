// Only types here: the desktop app shares this file and cannot load the script
// sandbox that these modules use.
import type { ResponseExecutionResults } from "./executionResults"
import type { ScriptExecutionResult } from "./preRequestScript"

export function scriptExecutionSucceeded(
  result: ScriptExecutionResult,
): boolean {
  return (
    result.success &&
    !result.persistence?.some((outcome) => outcome.status === "failed")
  )
}

export type ExecutionStatus = "success" | "error" | "warning"

/** One mark for all results; "warning" means cancelled or not evaluated. */
export function executionStatus(
  execution: ResponseExecutionResults | undefined,
): ExecutionStatus | null {
  const { tests, scripts, assertions, captures } = execution ?? {}
  if (!scripts && !assertions && !captures && !tests) return null
  if (
    (tests?.evaluated &&
      (tests.error ||
        tests.errors?.length ||
        tests.results.some((result) => !result.passed))) ||
    (scripts?.evaluated &&
      scripts.results.some(
        (result) => !result.cancelled && !scriptExecutionSucceeded(result),
      )) ||
    (assertions?.evaluated &&
      assertions.results.some((result) => !result.passed)) ||
    (captures?.evaluated && captures.results.some((result) => !result.success))
  ) {
    return "error"
  }
  if (
    tests?.cancelled ||
    scripts?.results.some((result) => result.cancelled) ||
    tests?.evaluated === false ||
    scripts?.evaluated === false ||
    assertions?.evaluated === false ||
    captures?.evaluated === false
  ) {
    return "warning"
  }
  return "success"
}
