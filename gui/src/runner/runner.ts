import type {
  Collection,
  RunPlace,
  RunResult,
  RunStep,
} from "../backend/noodle"
import { allRequests } from "../requests/tree"
import { elapsed } from "../response/units"

/** What to run, and how. */
export interface RunOptions {
  /** The checked requests; null for all, also those that are new. */
  chosen: string[] | null
  includeTags: string[]
  excludeTags: string[]
  /** Empty for none. */
  dataPath: string
  delayMs: number
  failFast: boolean
}

export const NO_OPTIONS: RunOptions = {
  chosen: null,
  includeTags: [],
  excludeTags: [],
  dataPath: "",
  delayMs: 0,
  failFast: false,
}

export interface RunRow extends RunPlace {
  key: string
  state: "waiting" | "sending" | "passed" | "failed" | "cancelled" | "skipped"
  status?: number
  timeMs?: number
}

export interface Run {
  /** For `cancel`, and to tell one run from another. */
  id: number
  environment?: string
  rows: RunRow[]
  running: boolean
  stopping?: boolean
  result?: Extract<RunResult, { summary: unknown }>
}

const keyOf = ({ id, iteration = 0 }: RunPlace) => `${iteration} ${id}`

/** The rows after a step. The others stay the same objects, so that they are not drawn again. */
export function takeStep(rows: RunRow[], step: RunStep): RunRow[] {
  if (step.type === "start") {
    const { requests, iterations } = step
    return Array.from({ length: iterations ?? 1 }, (_, at) =>
      requests.map(({ id, stage }): RunRow => {
        const iteration = iterations === undefined ? undefined : at
        const key = keyOf({ id, iteration })
        return { key, id, stage, iteration, state: "waiting" }
      }),
    ).flat()
  }
  const key = keyOf(step)
  return rows.map((row) => {
    if (row.key !== key) return row
    if (step.type !== "done") return { ...row, state: step.type }
    const { outcome: state, status, timeMs } = step
    return { ...row, state, status, timeMs }
  })
}

const isHook = ({ hooks }: Collection, id: string) =>
  id === hooks.setup || id === hooks.teardown

/** The requests that the tags leave to choose from, without setup and teardown. */
export function eligibleIds(
  collection: Collection,
  { includeTags, excludeTags }: RunOptions,
): Set<string> {
  return new Set(
    allRequests(collection.tree)
      .map(({ id }) => id)
      .filter((id) => {
        const tags = collection.tags[id] ?? []
        return (
          !isHook(collection, id) &&
          includeTags.every((tag) => tags.includes(tag)) &&
          !excludeTags.some((tag) => tags.includes(tag))
        )
      }),
  )
}

/** The requests that a run sends, in order, without setup and teardown. */
export const chosenIds = (eligible: Set<string>, { chosen }: RunOptions) =>
  chosen ? [...eligible].filter((id) => chosen.includes(id)) : [...eligible]

/** Checks these requests, or unchecks them when all of them are. */
export function toggled(
  { tree }: Pick<Collection, "tree">,
  { chosen }: RunOptions,
  ids: string[],
): string[] {
  // What the tags hide keeps its check for when they change.
  const before = new Set(chosen ?? allRequests(tree).map(({ id }) => id))
  const on = !ids.every((id) => before.has(id))
  for (const id of ids) {
    if (on) before.add(id)
    else before.delete(id)
  }
  return [...before]
}

const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`

/** "5 requests, 3 times", with setup and teardown. */
export function selectionText(
  count: number,
  { hooks }: Pick<Collection, "hooks">,
  dataRows?: number,
) {
  const extra = count ? Object.values(hooks).filter(Boolean).length : 0
  const times = dataRows && dataRows > 1 ? `, ${dataRows} times` : ""
  return `${plural(count + extra, "request")}${times}`
}

/** Why there is nothing to choose. */
export function noMatchText({ includeTags, excludeTags }: RunOptions) {
  if (excludeTags.length || includeTags.length > 1)
    return "No request matches the tags."
  return includeTags.length
    ? `No request has the tag ${includeTags[0]}.`
    : "No requests here yet."
}

const count = (rows: RunRow[], state: RunRow["state"]) =>
  rows.filter((row) => row.state === state).length

/** "7 of 11" */
export const progressText = ({ rows }: Run) =>
  `${rows.length - count(rows, "waiting") - count(rows, "sending")} of ${rows.length}`

/** How a run ended, in parts; what failed comes in its own color. */
export function outcome({
  rows,
  result,
}: Run): { text: string; bad?: boolean }[] {
  const failed = rows.filter(({ state }) => state === "failed")
  const passed = count(rows, "passed")
  const skipped = count(rows, "skipped")
  const cancelled = !!result?.cancelled
  const inSetup =
    failed.length > 0 && failed.every(({ stage }) => stage === "setup")
  return [
    ...(cancelled ? [{ text: "Stopped" }] : []),
    ...(failed.length
      ? [
          {
            text: inSetup ? "Setup failed" : `${failed.length} failed`,
            bad: true,
          },
        ]
      : []),
    ...(passed ? [{ text: `${passed} passed` }] : []),
    ...(skipped && !cancelled ? [{ text: `${skipped} skipped` }] : []),
  ].map((part, at, parts) =>
    at === parts.length - 1 && !skipped && !cancelled && result
      ? {
          ...part,
          text: `${part.text} in ${elapsed(result.summary.durationMs)}`,
        }
      : part,
  )
}

/** The numbers over the list: what failed and what passed of each kind of check. */
export function checkCounts({
  result,
}: Run): { title: string; failed: number; passed: number }[] {
  if (!result) return []
  const { summary } = result
  return [
    {
      title: "Requests",
      failed: summary.requestFailures,
      passed: summary.requestSuccesses,
    },
    {
      title: "Assertions",
      failed: summary.assertionFailures,
      passed: summary.assertionPasses,
    },
    {
      title: "Tests",
      failed: (summary.testFailures ?? 0) + (summary.testScriptErrors ?? 0),
      passed: summary.testPasses ?? 0,
    },
    // Those that worked say nothing about the requests.
    { title: "Captures", failed: summary.captureFailures, passed: 0 },
  ].filter(({ failed, passed }) => failed + passed > 0)
}

/** "smoke, not slow" */
export const tagsText = ({ includeTags, excludeTags }: RunOptions) =>
  [...includeTags, ...excludeTags.map((tag) => `not ${tag}`)].join(", ") ||
  "All tags"
