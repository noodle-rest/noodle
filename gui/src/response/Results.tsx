import { ArrowUpRight } from "lucide-react"
import type { ExecutionStatus } from "../../../src/executionStatus"
import type { ScriptSource } from "../../../src/preRequestScript"
import type {
  AssertionOperator,
  AssertionValue,
  TimelineEntry,
} from "../../../src/schema"
import { SCRIPT_TABS, type ScriptField } from "../../../src/scriptAuthoring"
import { entryResultsStatus } from "../../../src/ui/timeline/formatTimeline"
import type { SendResult } from "../backend/noodle"

type Execution = NonNullable<SendResult["execution"]>
type Log = NonNullable<Execution["tests"]>["logs"][number]

/** The tab with a check or script, and whose it is, unless it is that of the request. */
export interface Origin {
  tab: ScriptField | "assertions" | "captures"
  source?: ScriptSource
}

/** What the user can open from a failure. */
export interface Place {
  /** For example "Tests of Users". */
  title: string
  open: () => void
}

interface ResultItem {
  /** Without a value, it was cancelled or never ran. */
  passed?: boolean
  /** A text, or with a relation, an expression. */
  name: string
  relation?: string
  operand?: string
  /** What the response had. */
  value?: string
  /** Why it failed. */
  detail?: string
  ms?: number
  logs?: Log[]
  /** Where it is written. */
  origin?: Origin
}

export interface ResultGroup {
  title: string
  items: ResultItem[]
  logs?: Log[]
}

export const RELATIONS: Record<AssertionOperator, string> = {
  equals: "equals",
  notEquals: "does not equal",
  contains: "contains",
  notContains: "does not contain",
  matches: "matches",
  gt: "is more than",
  gte: "is at least",
  lt: "is less than",
  lte: "is at most",
  exists: "exists",
  notExists: "does not exist",
  isString: "is a string",
  isNumber: "is a number",
  isBoolean: "is a boolean",
  isArray: "is an array",
  isObject: "is an object",
  isNull: "is null",
  notNull: "is not null",
}

/** With its quotes, a text looks different from a number. */
const show = (value: AssertionValue | undefined) =>
  value === undefined ? undefined : JSON.stringify(value)

const reason = (expression: string, message: string) =>
  message === `Expression "${expression}" is missing`
    ? "Not in the response"
    : message

export function resultGroups({
  scripts,
  captures,
  assertions,
  tests,
}: Partial<Execution> = {}): ResultGroup[] {
  const group = (
    title: string,
    results: { evaluated: boolean } | undefined,
    items: ResultItem[],
    logs?: Log[],
  ): ResultGroup => ({
    title,
    items: results?.evaluated === false ? [{ name: "Not run" }] : items,
    ...(logs?.length && { logs }),
  })
  return [
    group(
      "Assertions",
      assertions,
      (assertions?.results ?? []).map((result) => {
        const { expression, operator, expected, actual, passed } = result
        // The value itself explains the other failures.
        const explains =
          actual === undefined ||
          (operator === "matches" && result.message !== "Regex did not match")
        return {
          passed,
          origin: { tab: "assertions" },
          name: expression,
          relation: RELATIONS[operator],
          operand: show(expected),
          value: show(actual),
          detail:
            !passed && explains
              ? reason(expression, result.message)
              : undefined,
        }
      }),
    ),
    group(
      "Tests",
      tests,
      [
        ...(tests?.results ?? []).map((test) => ({
          passed: test.passed,
          origin: { tab: "tests" as const, source: test.source },
          name: test.name,
          detail: test.passed ? undefined : test.message,
          ms: test.durationMs,
        })),
        // Only inherited scripts fill the list.
        ...(tests?.errors ?? [tests?.error ?? []].flat()).map((error) => ({
          passed: false,
          origin: { tab: "tests" as const, source: error.source },
          name: "Test script",
          detail: located(error),
        })),
        ...(tests?.cancelled ? [{ name: "Cancelled" }] : []),
      ],
      tests?.logs,
    ),
    group(
      "Captures",
      captures,
      (captures?.results ?? []).map((capture) => ({
        passed: capture.success,
        origin: { tab: "captures" },
        name: capture.variable,
        relation: "from",
        operand: capture.expression,
        ...(capture.success
          ? { value: show(capture.value) }
          : { detail: reason(capture.expression, capture.message) }),
      })),
    ),
    group(
      "Scripts",
      scripts,
      (scripts?.results ?? []).map((script) => {
        const unsaved = script.persistence?.find(
          ({ status }) => status === "failed",
        )
        const error = script.error ?? unsaved?.error
        const owner = script.source?.scopeId ?? script.scope
        return {
          passed: script.cancelled ? undefined : script.success && !unsaved,
          origin: {
            tab: SCRIPT_TABS.find(({ phase }) => phase === script.phase)!.id,
            source: script.source,
          },
          name: `${script.phase === "pre" ? "Before the request" : "After the response"}${script.scope === "request" ? "" : ` (${owner})`}`,
          detail: script.cancelled ? "Cancelled" : error && located(error),
          ms: script.durationMs,
          logs: script.logs,
        }
      }),
    ),
  ]
    .filter(({ items, logs }) => items.length || logs)
    .map(({ items, ...rest }) => ({
      ...rest,
      // What failed is first, then what never ran.
      items: [false, undefined, true].flatMap((outcome) =>
        items.filter(({ passed }) => passed === outcome),
      ),
    }))
}

/** The message, with its place in the script. */
function located({
  message,
  line,
  source,
}: {
  message: string
  line?: number
  source?: { sourcePath?: string }
}) {
  const place = [source?.sourcePath, line && `line ${line}`].filter(Boolean)
  return place.length ? `${message} (${place.join(", ")})` : message
}

/** The history only knows that a capture failed, or in old entries any check. */
export function entryResults(entry: TimelineEntry): ResultGroup[] {
  const groups = resultGroups(entry)
  const unnamed = (title: string, name: string, origin?: Origin) => [
    ...groups,
    { title, items: [{ passed: false, name, origin }] },
  ]
  if (entry.captureFailed)
    return unnamed("Captures", "The history does not save which one failed", {
      tab: "captures",
    })
  return entryResultsStatus(entry) === "error" && !countOf(groups, false)
    ? unnamed("Not saved", "A check failed that the history does not save")
    : groups
}

/** Also when there are no checks. A script that was cancelled has logs or a time. */
export const nothingRan = (groups: ResultGroup[]) =>
  groups.every(
    ({ items, logs }) =>
      !logs &&
      items.every(({ passed, ms }) => passed === undefined && ms === undefined),
  )

const countOf = (groups: ResultGroup[], outcome?: boolean) =>
  groups.flatMap(({ items }) => items).filter((it) => it.passed === outcome)
    .length

/** Each failure whose place is known, as one line. */
export const failuresOf = (groups: ResultGroup[]) =>
  groups
    .flatMap(({ items }) => items)
    .flatMap(({ passed, origin, name, relation, operand }) =>
      passed === false && origin
        ? [
            {
              text: [name, relation, operand].filter(Boolean).join(" "),
              origin,
            },
          ]
        : [],
    )

/** How many passed, or failed when one did. */
export function resultsBadge(
  groups: ResultGroup[],
  status?: ExecutionStatus | null,
) {
  if (!status) return null
  const [outcome, label, color] = {
    success: [true, "passed", "s2"] as const,
    error: [false, "failed", "s5"] as const,
    warning: [undefined, "not run", undefined] as const,
  }[status]
  const count = countOf(groups, outcome)
  if (!count) return null
  const text = `${count} ${label}`
  return (
    <span className={color} role="img" aria-label={text} title={text}>
      {count}
    </span>
  )
}

/** The same list as text, with the marks of the terminal app. */
export function resultsText(groups: ResultGroup[]): string {
  const logLines = (logs: Log[] = []) =>
    logs.flatMap(({ message }) =>
      message.split("\n").map((line) => `    ${line}`),
    )
  return groups
    .map(({ title, items, logs }) =>
      [
        title,
        ...items.flatMap((item) => {
          const { passed, name, relation, operand, value, detail, ms } = item
          const mark = passed ? "✓" : passed === false ? "✗" : "–"
          const check = [mark, name, relation, operand]
            .filter((part) => part !== undefined)
            .join(" ")
          const outcome = [
            value !== undefined && `${passed === false ? "got " : ""}${value}`,
            detail,
          ]
            .filter(Boolean)
            .join(" ")
          return [
            check +
              (outcome && `: ${outcome}`) +
              (ms === undefined ? "" : ` (${Math.round(ms)} ms)`),
            ...logLines(item.logs),
          ]
        }),
        ...logLines(logs),
      ].join("\n"),
    )
    .join("\n\n")
}

export function Results({
  groups,
  placeOf,
}: {
  groups: ResultGroup[]
  /** With it, a failure opens where it is written, unless that is gone. */
  placeOf?: (origin: Origin) => Place | undefined
}) {
  if (!groups.length)
    return (
      <p className="empty">
        Checks and scripts of this request show their results here.
      </p>
    )
  return (
    <div className="scroll results" tabIndex={-1}>
      {groups.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h3>
            {group.title}
            {group.items.some(({ passed }) => passed !== undefined) && (
              <small>{group.items.length}</small>
            )}
          </h3>
          <ul>
            {group.items.map((item, index) => (
              <Item
                key={index}
                item={item}
                place={
                  item.passed === false && item.origin
                    ? placeOf?.(item.origin)
                    : undefined
                }
              />
            ))}
          </ul>
          <Logs logs={group.logs} />
        </section>
      ))}
    </div>
  )
}

function Item({
  item: { passed, name, relation, operand, value, detail, ms, logs },
  place,
}: {
  item: ResultItem
  place?: Place
}) {
  return (
    <li
      className={passed === false ? "failed" : undefined}
      title={place && `Open ${place.title}`}
      // Not at the end of a selection of its text.
      onClick={place && (() => getSelection()?.isCollapsed && place.open())}
    >
      <span
        className={`dot ${passed ? "s2" : passed === false ? "s5" : ""}`}
        role="img"
        aria-label={passed ? "Passed" : passed === false ? "Failed" : "Not run"}
      />
      <span>
        {relation ? (
          <>
            <code>{name}</code> {relation} {operand && <code>{operand}</code>}
          </>
        ) : (
          name
        )}
      </span>
      {(value ?? detail) !== undefined && (
        <span className="outcome">
          {value !== undefined && (
            <>
              {passed === false && "got "}
              <code>{value}</code>
            </>
          )}{" "}
          {detail}
        </span>
      )}
      <span className="mark">
        {passed === false
          ? "Failed"
          : ms !== undefined && `${Math.round(ms)} ms`}
        {place && (
          <button
            type="button"
            className="icon-button"
            aria-label={`Open ${place.title}`}
          >
            <ArrowUpRight size={15} />
          </button>
        )}
      </span>
      <Logs logs={logs} />
    </li>
  )
}

/** What a script wrote with `console`. */
function Logs({ logs }: { logs?: Log[] }) {
  if (!logs?.length) return null
  return (
    <pre aria-label="Console">
      {logs.map(({ level, message }, index) => (
        <span key={index} className={level}>
          {message}
          {"\n"}
        </span>
      ))}
    </pre>
  )
}
