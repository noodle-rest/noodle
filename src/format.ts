// Formatting that the TUI and the CLI share.

export function relativeTime(ts: number): string {
  const diff = Date.now() - ts
  const sec = Math.floor(diff / 1000)
  if (sec < 5) return "now"
  if (sec < 60) return `${sec}s`
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}m`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h`
  const days = Math.floor(hr / 24)
  return `${days}d`
}

/** Local date and time, for example "2026-12-25 14:03:21". */
export function localTime(ts: number): string {
  return new Date(ts).toLocaleString("sv-SE")
}

/** The name of the file for an exported entry of the Timeline. */
export function entryFileName(id: string, timestamp: number): string {
  const base = id.split(/[\\/]/).at(-1) || "request"
  // File systems limit names to 255 bytes; the time and a suffix need room.
  const name = new TextDecoder()
    .decode(new TextEncoder().encode(base).subarray(0, 200))
    .replace(/\uFFFD+$/, "")
  const time = localTime(timestamp).replace(" ", "-").replaceAll(":", "")
  return `${name}-${time}.yml`
}

/** The name of the file for the exported activity of a folder. */
export const activityFileName = (
  path: string,
  environment?: string | null,
): string =>
  [path.split("/").at(-1), environment, "activity.csv"]
    .filter(Boolean)
    .join("-")

export function shortMethod(m: string): string {
  return m === "DELETE" ? "DEL" : m
}

export function formatDuration(ms: number): string {
  const rounded = Math.round(ms)
  return rounded < 1000 ? `${rounded}ms` : `${(rounded / 1000).toFixed(1)}s`
}

/** Rounding must not hide the last failures. */
export function successPercent(succeeded: number, completed: number): number {
  return succeeded < completed
    ? Math.min(99, Math.round((succeeded / completed) * 100))
    : 100
}
