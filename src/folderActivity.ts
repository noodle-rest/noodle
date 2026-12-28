import { randomUUID } from "node:crypto"
import { stripANSI } from "bun"
import type { Folder, Method, Request, TimelineEntry } from "./schema"
import { responseExecutionSucceeded, testsSucceeded } from "./executionResults"
import {
  DEFAULT_TIMELINE_MAX_ENTRIES,
  loadRuns,
  loadTimeline,
  saveRuns,
  type ActivityRun,
} from "./filestore"
import {
  formatDuration,
  relativeTime,
  shortMethod,
  successPercent,
} from "./format"
import { scriptExecutionSucceeded } from "./preRequestScript"
import { redactKnownSecrets, type RedactionSecret } from "./secrets/redact"
import { truncateToWidth } from "./ui/format"
import { entryKey } from "./ui/timeline/formatTimeline"
import { flattenRequests } from "./ui/tree"

const RECENT_FAILURES = 5
const RUN_REASON_LENGTH = 500

/** A manual send without its request and response, or a whole run. */
export interface ActivitySend {
  key: string
  timestamp: number
  source: "manual" | ActivityRun["source"]
  envName?: string
  cancelled: boolean
  /** Only for 2xx and 3xx responses. */
  timeMs?: number
  /** Only for runs, where `timeMs` is the typical time. */
  slowestMs?: number
  /** Why the send failed; absent for successful and cancelled sends. */
  failure?: string
}

export interface ChildRequest {
  id: string
  name: string
  method: Method
}

export interface RequestHistory extends ChildRequest {
  /** Null when a history file could not be read. */
  sends: ActivitySend[] | null
}

export interface RequestActivity extends ChildRequest {
  state: "sent" | "never-sent" | "no-saved-sends" | "unreadable"
  typicalMs: number | null
  slowestMs: number | null
  lastSent: number | null
  /** Sends that were not cancelled, and runs. */
  completed: number
  succeeded: number
  lastFailure: string | null
}

export interface ActivityFailure extends Omit<ChildRequest, "id"> {
  key: string
  requestId: string
  source: ActivitySend["source"]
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

export function oneLine(text: string): string {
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
    source: "manual",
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

function runSend(run: ActivityRun): ActivitySend {
  const { id, timestamp, source, envName, sent, failed, reason } = run
  const cause = reason ?? "Request failed"
  return {
    key: id,
    timestamp,
    source,
    envName,
    cancelled: false,
    // History files are not validated.
    ...(Number.isFinite(run.typicalMs) && { timeMs: run.typicalMs }),
    ...(Number.isFinite(run.slowestMs) && { slowestMs: run.slowestMs }),
    ...(failed > 0 && {
      failure: oneLine(
        sent > 1 ? `${failed} of ${sent} failed: ${cause}` : cause,
      ),
    }),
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
  let limited = false
  const requests = histories.map(
    ({ id, name, method, sends }): RequestActivity => {
      // Each file has its own limit. The Timeline shows no older entries.
      const saved = [true, false].map((manual) =>
        (sends ?? []).filter((send) => (send.source === "manual") === manual),
      )
      const full = saved.some(
        (list) => list.length > 0 && list.length >= maxEntries,
      )
      limited ||= full
      const selected = saved
        .flatMap((list) => list.slice(0, maxEntries))
        .filter((send) => (send.envName ?? null) === environment)
        .sort((a, b) => b.timestamp - a.timestamp)
      const finished = selected.filter((send) => !send.cancelled)
      const failed = finished.flatMap(({ key, source, timestamp, failure }) =>
        failure === undefined
          ? []
          : [
              {
                key,
                requestId: id,
                name,
                method,
                source,
                timestamp,
                reason: failure,
              },
            ],
      )
      failures.push(...failed)
      completed += finished.length
      succeeded += finished.length - failed.length
      const sorted = (values: (number | undefined)[]) =>
        values.filter((value) => value !== undefined).sort((a, b) => a - b)
      const times = sorted(finished.map(({ timeMs }) => timeMs))
      const slowest = sorted(
        finished.map(({ timeMs, slowestMs }) => slowestMs ?? timeMs),
      )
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
                full
                ? "no-saved-sends"
                : "never-sent",
        typicalMs: median(times),
        slowestMs: slowest.at(-1) ?? null,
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
    limited,
    onlyElsewhere:
      sentRequests === 0 && histories.some(({ sends }) => !!sends?.length),
  }
}

/** Nested requests, named by their path relative to the folder. */
export function folderRequests(folder: Folder): ChildRequest[] {
  return activityRequests(
    flattenRequests(folder.children),
    folder.path.length + 1,
  )
}

/** Names requests by their path, without its first `skip` characters. */
export function activityRequests(
  requests: Pick<Request, "id" | "name" | "method">[],
  skip = 0,
): ChildRequest[] {
  return requests.map(({ id, name, method }) => {
    const relativeId = id.slice(skip)
    const directory = relativeId.slice(0, relativeId.lastIndexOf("/") + 1)
    return { id, name: oneLine(directory + name), method }
  })
}

export async function loadHistories(
  collectionDir: string,
  requests: ChildRequest[],
): Promise<RequestHistory[]> {
  return Promise.all(
    requests.map(async (request) => {
      try {
        const [entries, runs] = await Promise.all([
          loadTimeline(collectionDir, request.id),
          loadRuns(collectionDir, request.id),
        ])
        const sends = [...entries.map(activitySend), ...runs.map(runSend)]
        // History files are not validated.
        for (const send of sends) new Date(send.timestamp).toISOString()
        return { ...request, sends }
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

/** For text that leaves the tab: a URL can hold credentials. */
function hideUrls(text: string): string {
  return text.replace(/(?:[a-z][a-z\d+.-]{0,30}:\/\/|https?:)\S+/gi, "<url>")
}

/** Also hides the invalid URL that an error quotes. */
function reasonWithoutUrls(reason: string): string {
  return hideUrls(reason.replace(/(\binvalid url) .*/i, "$1"))
}

/** Imports can name a request after its URL. */
function requestWithoutUrls(request: RequestActivity): RequestActivity {
  return {
    ...request,
    name: hideUrls(request.name),
    lastFailure: request.lastFailure && reasonWithoutUrls(request.lastFailure),
  }
}

export function activityWithoutUrls(activity: FolderActivity): FolderActivity {
  return {
    ...activity,
    requests: activity.requests.map(requestWithoutUrls),
    failures: activity.failures.map((failure) => ({
      ...failure,
      name: hideUrls(failure.name),
      reason: reasonWithoutUrls(failure.reason),
    })),
  }
}

/** What the Activity tab shows, with one row per request. */
export function activityCsv(
  requests: RequestActivity[],
  environment: string | null,
): string {
  const round = (value: number | null) => value && Math.round(value)
  const rows = requests.map(requestWithoutUrls).map((request) => {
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
      request.lastFailure,
    ]
  })
  const header =
    "environment,request,method,state,results,succeeded,median_ms,slowest_ms,last_sent,last_failure"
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

/** Texts that the tab and the command both show. */
export function activitySummary(activity: FolderActivity) {
  const { requests, sentRequests, completed, succeeded, limited } = activity
  return {
    sent: `${sentRequests} of ${requests.length} request${requests.length === 1 ? "" : "s"}`,
    success:
      completed > 0 ? `${successPercent(succeeded, completed)}%` : undefined,
    // Older results are evicted at the limit.
    results: `of ${completed}${limited ? "+" : ""} result${completed === 1 && !limited ? "" : "s"}`,
  }
}

export function elsewhereNote(environment: string | null): string[] {
  return [
    environment
      ? `No saved sends in ${environment}.`
      : "No saved sends without an environment.",
    "Other environments have some.",
  ]
}

export function requestCells(request: RequestActivity) {
  const { method, state, typicalMs, slowestMs, lastSent } = request
  return {
    method: shortMethod(method),
    time:
      state !== "sent"
        ? ""
        : typicalMs === null
          ? "\u2014"
          : formatDuration(typicalMs),
    slowest: slowestMs === null ? "" : `max ${formatDuration(slowestMs)}`,
    last: lastSent === null ? "" : relativeTime(lastSent),
  }
}

export interface RunRecorder {
  add: (entry: TimelineEntry, secrets: readonly RedactionSecret[]) => void
  save: () => Promise<void>
}

// Runs that have not saved their records yet.
const openRuns = new Set<RunRecorder["save"]>()

/** Saves what the current runs finished, for a quit that stops them. */
export async function flushRuns(): Promise<void> {
  await Promise.all([...openRuns].map((save) => save()))
}

/** Collects the records of one run, or returns undefined when none are kept. */
export function recordRun(
  collectionDir: string,
  source: ActivityRun["source"],
  maxEntries = DEFAULT_TIMELINE_MAX_ENTRIES,
): RunRecorder | undefined {
  if (process.env.CI || maxEntries === 0) return undefined
  const startedAt = Date.now()
  const results = new Map<string, ActivitySend[]>()
  const secrets: RedactionSecret[] = []
  let sent = false
  const save = async () => {
    // Only once, also when a quit already saved the run.
    if (!openRuns.delete(save) || !sent) return
    const runs = [...results].map(
      ([requestId, sends]): [string, ActivityRun] => {
        const times = sends
          .flatMap(({ timeMs }) => (timeMs === undefined ? [] : [timeMs]))
          .sort((a, b) => a - b)
        const failures = sends.flatMap(({ failure }) => failure ?? [])
        const { timestamp, envName } = sends.at(-1)!
        return [
          requestId,
          {
            id: randomUUID(),
            timestamp,
            source,
            ...(envName !== undefined && { envName }),
            sent: sends.length,
            failed: failures.length,
            ...(times.length > 0 && {
              typicalMs: median(times)!,
              slowestMs: times.at(-1)!,
            }),
            ...(failures.length > 0 && {
              reason: truncateToWidth(
                // A later request can show that an earlier text was secret.
                reasonWithoutUrls(redactKnownSecrets(failures[0]!, secrets)),
                RUN_REASON_LENGTH,
              ),
            }),
          },
        ]
      },
    )
    // Missing history must not change what the run returns or prints.
    await saveRuns(collectionDir, runs, maxEntries, startedAt).catch(() => {})
  }
  openRuns.add(save)
  return {
    add(entry, known) {
      secrets.push(...known)
      const send = activitySend(entry)
      if (send.cancelled) return
      // Without either, it failed before HTTP, as with a failed pre script.
      sent ||=
        entry.response !== undefined ||
        !!entry.network?.some(({ type }) => type === "request")
      const sends = results.get(entry.request.id)
      if (sends) sends.push(send)
      else results.set(entry.request.id, [send])
    },
    save,
  }
}
