import { useEffect, useMemo, useState } from "react"
import { stripANSI } from "bun"
import type { TimelineEntry, Method, Folder } from "../schema"
import { responseExecutionSucceeded, testsSucceeded } from "../executionResults"
import { loadTimeline } from "../filestore"
import { scriptExecutionSucceeded } from "../preRequestScript"
import { entryKey } from "./timeline/formatTimeline"
import { flattenRequests } from "./tree"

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
  lastSent: number | null
  /** Sends that were not cancelled. */
  completed: number
  succeeded: number
  lastFailure: string | null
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
      const failed = finished.flatMap(({ key, timestamp, failure }) =>
        failure === undefined
          ? []
          : [{ key, requestId: id, name, method, timestamp, reason: failure }],
      )
      failures.push(...failed)
      completed += finished.length
      succeeded += finished.length - failed.length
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
        lastSent: selected[0]?.timestamp ?? null,
        completed: finished.length,
        succeeded: finished.length - failed.length,
        lastFailure: failed[0]?.reason ?? null,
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

async function loadHistories(
  collectionDir: string,
  requests: ChildRequest[],
): Promise<RequestHistory[]> {
  return Promise.all(
    requests.map(async (request) => {
      try {
        const entries = await loadTimeline(collectionDir, request.id)
        return { ...request, sends: entries.map(activitySend) }
      } catch {
        return { ...request, sends: null }
      }
    }),
  )
}

function csvCell(value: string | number | null): string {
  if (typeof value !== "string") return String(value ?? "")
  // A spreadsheet would run text from a server or a file name as a formula.
  const text = /^[\s\p{Cc}]*[=+\-@]/u.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** An exported file gets shared, and a URL can hold credentials. */
function withoutUrls(text: string): string {
  return text
    .replace(/(\binvalid url) .*/i, "$1")
    .replace(/[a-z][a-z\d+.-]{0,30}:\/\/\S+/gi, "<url>")
}

/** What the Activity tab shows, with one row per request. */
export function activityCsv(
  requests: RequestActivity[],
  environment: string | null,
): string {
  const round = (value: number | null) => value && Math.round(value)
  const rows = requests.map((request) => {
    const counted = request.state !== "unreadable"
    return [
      environment ?? "No environment",
      request.name,
      request.method,
      request.state.replaceAll("-", " "),
      counted ? request.completed : null,
      counted ? request.succeeded : null,
      round(request.typicalMs),
      round(request.slowestMs),
      request.lastSent && new Date(request.lastSent).toISOString(),
      request.lastFailure && withoutUrls(request.lastFailure),
    ]
  })
  const header =
    "environment,request,method,state,saved_sends,succeeded,median_ms,slowest_ms,last_sent,last_failure"
  // Excel needs the byte order mark to read UTF-8.
  return `\uFEFF${[header, ...rows.map((row) => row.map(csvCell).join(","))].join("\r\n")}\r\n`
}

/** Reads the history again, since the tab may not be open. */
export async function loadActivityCsv(
  collectionDir: string,
  folder: Folder,
  environment: string | null,
  maxEntries: number,
): Promise<string> {
  const histories = await loadHistories(collectionDir, folderRequests(folder))
  const { requests } = computeFolderActivity(histories, environment, maxEntries)
  return activityCsv(requests, environment)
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
    void loadHistories(collectionDir, requests).then((histories) => {
      if (current) setLoaded({ scope, histories })
    })
    return () => {
      current = false
    }
  }, [active, collectionDir, empty, historyVersion, requestsKey, scope])

  if (empty) return NO_REQUESTS
  return loaded?.scope === scope ? loaded.histories : null
}
