import { stringWidth } from "bun"
import type { TimelineEntry, Method } from "../../schema"
import { REDACTED } from "../../secrets/redact"
import { executionStatus, type ExecutionStatus } from "../../executionStatus"
import { relativeTime } from "../../format"
import { formatTransferSize } from "../format"

/** Entries from before IDs were saved are found by their time. */
export function entryKey(entry: TimelineEntry): string {
  return entry.id ?? String(entry.timestamp)
}

export function entryMethod(entry: TimelineEntry): Method {
  return entry.request.method
}

export function entryStatus(entry: TimelineEntry): number | null {
  if (entry.response) return entry.response.status
  if (entry.cancelled) return null
  if (entry.error) return 0
  return null
}

/** In older entries only `ok` tells that a capture failed. */
export function entryResultsStatus(
  entry: TimelineEntry,
): ExecutionStatus | null {
  const status = executionStatus(entry)
  return entry.captureFailed ||
    (entry.ok === false && entry.response && entry.response.status < 400)
    ? "error"
    : status
}

// Rows show more than the time only while the URLs keep this many columns.
const DETAILS_URL_WIDTH = 40
export const MIN_URL_WIDTH = 10

/**
 * The right side of each row, in columns that all rows share. A narrow list
 * drops the environment first, then the size, the TTFB, and the time.
 */
export function timelineDetails(
  entries: TimelineEntry[],
  /** For the URL and this text. */
  free: number,
): string[] {
  const widest = (texts: string[]) =>
    Math.max(0, ...texts.map((text) => stringWidth(text)))
  const column = (texts: string[], alignLeft = false) => {
    const width = widest(texts)
    // Without any value, the column is not there.
    if (!width) return texts
    return texts.map((value) => {
      const text = value || "-"
      const space = " ".repeat(width - stringWidth(text))
      return alignLeft ? text + space : space + text
    })
  }
  const ok = (entry: TimelineEntry) =>
    entryIsError(entry) ? undefined : entry.response
  const waits = entries.map((entry) => {
    const timings = ok(entry)?.timings
    return timings ? `${Math.round(timings.ttfbMs)}ms` : ""
  })
  const env = column(
    entries.map((entry) => entry.envName ?? ""),
    true,
  )
  const waitWidth = widest(waits)
  const ttfb = column(
    waits.map((text) => text && `TTFB ${text.padStart(waitWidth)}`),
  )
  const size = column(
    entries.map((entry) => {
      const response = ok(entry)
      return response
        ? formatTransferSize(response.size, response.transfer)
        : ""
    }),
  )
  const time = column(
    entries.map((entry) =>
      // The details show how long a cancelled send took.
      entry.cancelled
        ? "cancelled"
        : // The status column already says ERR when there is no response.
          entryStatus(entry) === 0
          ? ""
          : entryTiming(entry),
    ),
  )
  const ago = column(entries.map((entry) => relativeTime(entry.timestamp)))
  const join = (columns: string[][]) =>
    entries.map((_, index) =>
      columns
        .map((texts) => texts[index]!)
        .filter((text) => text !== "")
        .join("  "),
    )
  const urlWidth = Math.min(
    DETAILS_URL_WIDTH,
    widest(entries.map(formatRequestUrl)),
  )
  const fits = (texts: string[], url: number) => widest(texts) + url <= free
  return (
    [
      [env, ttfb, size, time, ago],
      [ttfb, size, time, ago],
      [ttfb, time, ago],
    ]
      .map(join)
      .find((texts) => fits(texts, urlWidth)) ??
    [join([time, ago])].find((texts) => fits(texts, MIN_URL_WIDTH)) ??
    ago
  )
}

export function entrySize(entry: TimelineEntry): number | null {
  if (entry.response) return entry.response.size
  return null
}

export function entryTiming(entry: TimelineEntry): string {
  if (entry.response)
    return `${Math.round(entry.response.timeMs)}ms${entry.cancelled ? " · cancelled" : ""}`
  if (entry.cancelled) return "cancelled"
  if (entry.error) return "ERR"
  return "-"
}

export function entryIsError(entry: TimelineEntry): boolean {
  return !entry.cancelled && entry.error !== undefined
}

export function formatRequestDisplayName(entry: TimelineEntry): string {
  const { id, name } = entry.request
  const slashIdx = id.lastIndexOf("/")
  if (slashIdx !== -1) {
    const folder = id.slice(0, slashIdx)
    return `${folder}/${name || id.slice(slashIdx + 1)}`
  }
  return name || id
}

export function formatRequestUrl(entry: TimelineEntry): string {
  const u = entry.request.url
  const params = entry.request.params
  const enabled = params.filter((p) => p.enabled)
  if (enabled.length === 0) return u
  const qs = enabled
    .map(
      (p) =>
        `${encodeTimelineQueryPart(p.name)}=${encodeTimelineQueryPart(p.value)}`,
    )
    .join("&")
  if (u.includes("?")) return `${u}&${qs}`
  return `${u}?${qs}`
}

function encodeTimelineQueryPart(value: string): string {
  return encodeURIComponent(value).replaceAll(
    encodeURIComponent(REDACTED),
    REDACTED,
  )
}

export function maskedAuthHeader(
  auth: TimelineEntry["request"]["auth"],
): { key: string; value: string } | null {
  if (!auth || auth.type === "none" || auth.type === "inherit") return null
  if (auth.type === "bearer")
    return { key: "Authorization", value: "Bearer ••••••••" }
  if (auth.type === "basic")
    return { key: "Authorization", value: "Basic ••••••••" }
  if (auth.type === "ntlm")
    return { key: "Authorization", value: "NTLM ••••••••" }
  if (auth.type === "aws_sigv4")
    return { key: "Authorization", value: "AWS4-HMAC-SHA256 ••••••••" }
  if (auth.type === "oauth1" && auth.placement === "header")
    return { key: "Authorization", value: "OAuth ••••••••" }
  if (auth.type === "oauth2" && auth.token_placement === "header") {
    return {
      key: auth.token_header,
      value: auth.token_prefix ? `${auth.token_prefix} ••••••••` : "••••••••",
    }
  }
  if (auth.type === "api_key" && auth.placement === "header") {
    return { key: auth.key, value: "••••••••" }
  }
  return null
}

export function buildDetailRequestHeaders(
  auth: TimelineEntry["request"]["auth"],
  headers: TimelineEntry["request"]["headers"],
  sentHeaders?: Record<string, string> | null,
): { key: string; value: string }[] {
  const authHeader = maskedAuthHeader(auth)
  const skipKeys = new Set<string>()
  if (authHeader) {
    skipKeys.add(authHeader.key.toLowerCase())
  }
  const merged = [
    ...(authHeader ? [authHeader] : []),
    ...Object.entries(headers)
      .filter(
        ([key, value]) => value.enabled && !skipKeys.has(key.toLowerCase()),
      )
      .map(([key, value]) => ({ key, value: value.value })),
  ]
  merged.sort((a, b) => a.key.localeCompare(b.key))
  // Then the headers Noodle added while sending, such as Host.
  const listed = new Set(merged.map(({ key }) => key.toLowerCase()))
  const added = Object.entries(sentHeaders ?? {})
    .filter(([key]) => !listed.has(key.toLowerCase()))
    .map(([key, value]) => ({ key, value }))
    .sort((a, b) => a.key.localeCompare(b.key))
  return [...merged, ...added]
}

/** The body as text; forms show one field per line, files only their path. */
export function requestBodyText(
  request: TimelineEntry["request"],
): string | undefined {
  // A hand-edited timeline file can hold anything here; that is not shown.
  if (Array.isArray(request.formData))
    return request.formData
      .filter(
        (field) =>
          typeof field?.name === "string" && typeof field.value === "string",
      )
      .map(
        ({ name, value, type }) =>
          `${name}: ${type === "file" ? "[file] " : ""}${value}`,
      )
      .join("\n")
  if (typeof request.filePath === "string") return `[file] ${request.filePath}`
  return typeof request.body === "string" ? request.body : undefined
}

/** Older entries do not say what a form or binary body held. */
export function requestBodyNotSaved({
  bodyType,
  formData,
  filePath,
}: TimelineEntry["request"]): boolean {
  return bodyType === "multipart" || bodyType === "urlencoded"
    ? formData === undefined
    : bodyType === "binary" && filePath === undefined
}
