import type { ExecutionStatus } from "../../../src/executionStatus"
import type { TimelineEntry } from "../../../src/schema"
import { entryResultsStatus } from "../../../src/ui/timeline/formatTimeline"
import type { SendResult } from "../backend/noodle"

interface ResultItem {
  /** Without a value, it was cancelled or never ran. */
  passed?: boolean
  name: string
  detail?: string
}

export function resultItems(
  execution: SendResult["execution"] = {},
): ResultItem[] {
  const { scripts, captures, assertions, tests } = execution
  const notRun = (group: { evaluated: boolean } | undefined, name: string) =>
    group?.evaluated === false ? [{ name }] : []
  return [
    ...notRun(scripts, "Scripts"),
    ...(scripts?.results ?? []).map((script) => {
      const unsaved = script.persistence?.find(
        ({ status }) => status === "failed",
      )
      return {
        passed: script.cancelled ? undefined : script.success && !unsaved,
        name: `${script.phase === "pre" ? "Pre" : "Post"} script (${script.scope})`,
        detail: script.cancelled
          ? "Cancelled"
          : (script.error ?? unsaved?.error)?.message,
      }
    }),
    ...notRun(captures, "Captures"),
    ...(captures?.results ?? []).map((capture) => ({
      passed: capture.success,
      name: `Capture ${capture.variable} from ${capture.expression}`,
      detail: capture.success ? undefined : capture.message,
    })),
    ...notRun(assertions, "Assertions"),
    ...(assertions?.results ?? []).map((assertion) => ({
      passed: assertion.passed,
      name: `${assertion.expression} ${assertion.operator} ${assertion.expected === undefined ? "" : JSON.stringify(assertion.expected)}`,
      detail: assertion.passed ? undefined : assertion.message,
    })),
    ...notRun(tests, "Tests"),
    ...(tests?.results ?? []).map((test) => ({
      passed: test.passed,
      name: test.name,
      detail: test.passed ? undefined : test.message,
    })),
    // Only inherited scripts fill the list.
    ...(tests?.errors ?? [tests?.error ?? []].flat()).map((error) => ({
      passed: false,
      name: "Test script",
      detail: error.message,
    })),
    ...(tests?.cancelled ? [{ name: "Tests", detail: "Cancelled" }] : []),
  ]
}

/** The history only knows that a capture failed, not which one. */
export function entryResults(entry: TimelineEntry): ResultItem[] {
  const items = resultItems(entry)
  return entryResultsStatus(entry) === "error" &&
    !items.some(({ passed }) => passed === false)
    ? [
        ...items,
        {
          passed: false,
          name: "A check that the history does not save, such as a capture",
        },
      ]
    : items
}

/** How many passed, or failed when one did. */
export function resultsBadge(
  items: ResultItem[],
  status?: ExecutionStatus | null,
) {
  if (!status) return null
  const [outcome, label, color] = {
    success: [true, "passed", "s2"] as const,
    error: [false, "failed", "s5"] as const,
    warning: [undefined, "not run", undefined] as const,
  }[status]
  const count = items.filter(({ passed }) => passed === outcome).length
  if (!count) return null
  const text = `${count} ${label}`
  return (
    <span className={color} role="img" aria-label={text} title={text}>
      {count}
    </span>
  )
}

export function Results({ items }: { items: ResultItem[] }) {
  if (!items.length)
    return (
      <p className="empty">
        Checks and scripts of this request show their results here.
      </p>
    )
  return (
    <ul className="scroll results" tabIndex={-1}>
      {items.map(({ passed, name, detail }, index) => (
        <li key={index}>
          <strong className={passed ? "s2" : passed === false ? "s5" : "off"}>
            {passed ? "Passed" : passed === false ? "Failed" : "Not run"}
          </strong>
          <span>{name}</span>
          {detail && <small>{detail}</small>}
        </li>
      ))}
    </ul>
  )
}
