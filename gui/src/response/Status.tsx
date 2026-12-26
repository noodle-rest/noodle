import type { TimelineEntry } from "../../../src/schema"
import {
  entryIsError,
  entryStatus,
} from "../../../src/ui/timeline/formatTimeline"

export const statusClass = (status: number | null) =>
  status === null ? "" : `s${Math.floor(status / 100)}`

export function Status({ code, text = "" }: { code: number; text?: string }) {
  return (
    <strong className={statusClass(code)}>
      {code} {text}
    </strong>
  )
}

/** The status of a request in the history. */
export function EntryStatus({ entry }: { entry: TimelineEntry }) {
  const status = entryStatus(entry)
  return entryIsError(entry) ? (
    <strong className="s5">ERR</strong>
  ) : (
    <strong className={statusClass(status)}>{status ?? "---"}</strong>
  )
}
