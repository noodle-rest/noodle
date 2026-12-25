import { useEffect, useMemo, useState } from "react"
import { stripANSI } from "bun"
import type { TimelineEntry, Method, Folder } from "../schema"
import { responseExecutionSucceeded, testsSucceeded } from "../executionResults"
import { loadTimeline } from "../filestore"
import { scriptExecutionSucceeded } from "../preRequestScript"
import { entryKey } from "./timeline/formatTimeline"
import { flattenRequests } from "./tree"

const RECENT_RESULTS = 8
const RECENT_FAILURES = 5

/** A saved send without its request and response, which can be large. */
export interface ActivitySend {
  key: string
  timestamp: number
  envName?: string
  cancelled: boolean
  /** Only for 2xx and 3xx responses. */
  timeMs?: number
  /** Why the send failed; absent for successful and cancelled sends. */
  failure?: string
}

interface ChildRequest {
  id: string
  name: string
  method: Method
}

export interface RequestHistory extends ChildRequest {
  /** Newest first; null when the history file could not be read. */
  sends: ActivitySend[] | null
}

export interface RequestActivity extends ChildRequest {
  state: "sent" | "never-sent" | "no-saved-sends" | "unreadable"
  typicalMs: number | null
  slowestMs: number | null
  /** Success of the latest sends, oldest first. */
  results: boolean[]
  lastSent: number | null
}

export interface ActivityFailure extends Omit<ChildRequest, "id"> {
  key: string
  requestId: string
  timestamp: number
  reason: string
}

export interface FolderActivity {
  requests: RequestActivity[]
  failures: ActivityFailure[]
  sentRequests: number
  completed: number
  succeeded: number
  /** A request reached the history limit, so older sends are gone. */
  limited: boolean
  /** Sends exist, but none in the selected environment. */
  onlyElsewhere: boolean
}

function oneLine(text: string): string {
  return stripANSI(text)
    .replace(/\s+/g, " ")
    .replace(/\p{Cc}/gu, "")
    .trim()
}

function entrySucceeded(entry: TimelineEntry): boolean {
  // Entries from before `ok` was saved.
  return (
    entry.ok ??
    (!entry.error &&
      entry.response !== undefined &&
      entry.response.status >= 200 &&
      responseExecutionSucceeded(entry.response.status, entry))
  )
}

/** The first cause of a failed send, from text the entry already redacted. */
export function failureReason(entry: TimelineEntry): string {
  const { error, response, assertions, tests } = entry
  const failedScript = (phase: "pre" | "post") =>
    entry.scripts?.results.find(
      (script) => script.phase === phase && !scriptExecutionSucceeded(script),
    )
  const describe = (label: string, detail?: string) =>
    oneLine(detail ? `${label}: ${detail}` : label)

  const pre = failedScript("pre")
  // A pre script that failed is itself the error of the entry.
  if (error && pre?.success !== false)
    return oneLine(error.message) || "Request failed"
  if (pre) return describe("Pre script failed", pre.error?.message)
  if (response && response.status >= 400)
    return oneLine(`${response.status} ${response.statusText ?? ""}`)
  const assertion = assertions?.results.find((result) => !result.passed)
  if (assertion) return describe("Assertion failed", assertion.message)
  if (tests && !testsSucceeded(tests)) {
    const test = tests.results.find((result) => !result.passed)
    if (test) return describe("Test failed", test.name)
    const testError = tests.error ?? tests.errors?.[0]
    if (testError) return describe("Test script error", testError.message)
  }
  const post = failedScript("post")
  if (post) return describe("Post script failed", post.error?.message)
  // Failed captures are not saved.
  return "Check failed"
}

export function activitySend(entry: TimelineEntry): ActivitySend {
  const { response, cancelled } = entry
  return {
    key: entryKey(entry),
    timestamp: entry.timestamp,
    envName: entry.envName,
    cancelled: cancelled === true,
    ...(!cancelled &&
      response &&
      response.status >= 200 &&
      response.status < 400 &&
      // History files are not validated.
      Number.isFinite(response.timeMs) && { timeMs: response.timeMs }),
    ...(!cancelled &&
      !entrySucceeded(entry) && { failure: failureReason(entry) }),
  }
}

function median(sorted: number[]): number | null {
  if (sorted.length === 0) return null
  const middle = sorted.length >> 1
  return sorted.length % 2
    ? sorted[middle]!
    : (sorted[middle - 1]! + sorted[middle]!) / 2
}

export function computeFolderActivity(
  histories: RequestHistory[],
  /** Null covers the sends without an environment. */
  environment: string | null,
  maxEntries: number,
): FolderActivity {
  const failures: ActivityFailure[] = []
  let completed = 0
  let succeeded = 0
  const requests = histories.map(
    ({ id, name, method, sends }): RequestActivity => {
      // The Timeline shows no older entries, so they could not be opened.
      const selected = (sends ?? [])
        .slice(0, maxEntries)
        .filter((send) => (send.envName ?? null) === environment)
      const finished = selected.filter((send) => !send.cancelled)
      completed += finished.length
      for (const { key, timestamp, failure } of finished) {
        if (failure === undefined) succeeded++
        else
          failures.push({
            key,
            requestId: id,
            name,
            method,
            timestamp,
            reason: failure,
          })
      }
      const times = finished
        .flatMap(({ timeMs }) => (timeMs === undefined ? [] : [timeMs]))
        .sort((a, b) => a - b)
      return {
        id,
        name,
        method,
        state:
          sends === null
            ? "unreadable"
            : selected.length > 0
              ? "sent"
              : // Other environments may have pushed the sends out.
                sends.length > 0 && sends.length >= maxEntries
                ? "no-saved-sends"
                : "never-sent",
        typicalMs: median(times),
        slowestMs: times.at(-1) ?? null,
        results: finished
          .slice(0, RECENT_RESULTS)
          .map((send) => send.failure === undefined)
          .reverse(),
        lastSent: selected[0]?.timestamp ?? null,
      }
    },
  )
  const sentRequests = requests.filter(({ state }) => state === "sent").length
  return {
    requests,
    failures: failures
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, RECENT_FAILURES),
    sentRequests,
    completed,
    succeeded,
    limited: histories.some(
      ({ sends }) => sends !== null && sends.length >= maxEntries,
    ),
    onlyElsewhere:
      sentRequests === 0 && histories.some(({ sends }) => !!sends?.length),
  }
}

const NO_REQUESTS: RequestHistory[] = []

/** Nested requests, named by their path relative to the folder. */
function folderRequests(folder: Folder): ChildRequest[] {
  return flattenRequests(folder.children).map(({ id, name, method }) => {
    const relativeId = id.slice(folder.path.length + 1)
    const directory = relativeId.slice(0, relativeId.lastIndexOf("/") + 1)
    return { id, name: oneLine(directory + name), method }
  })
}

/** Returns null until the history of this folder has loaded. */
export function useFolderActivity(
  collectionDir: string,
  folder: Folder | null,
  active: boolean,
  historyVersion = 0,
): RequestHistory[] | null {
  const scope = JSON.stringify([collectionDir, folder?.path])
  // A string, so folder edits that leave the requests alone do not reload.
  const requestsKey = useMemo(
    () => JSON.stringify(folder ? folderRequests(folder) : []),
    [folder],
  )
  const [loaded, setLoaded] = useState<{
    scope: string
    histories: RequestHistory[]
  } | null>(null)

  const empty = requestsKey === "[]"
  useEffect(() => {
    if (!active || empty) return
    let current = true
    const requests = JSON.parse(requestsKey) as ChildRequest[]
    void Promise.all(
      requests.map(async (request): Promise<RequestHistory> => {
        try {
          const entries = await loadTimeline(collectionDir, request.id)
          return { ...request, sends: entries.map(activitySend) }
        } catch {
          return { ...request, sends: null }
        }
      }),
    ).then((histories) => {
      if (current) setLoaded({ scope, histories })
    })
    return () => {
      current = false
    }
  }, [active, collectionDir, empty, historyVersion, requestsKey, scope])

  if (empty) return NO_REQUESTS
  return loaded?.scope === scope ? loaded.histories : null
}
