import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { relativeTime } from "../../../src/format"
import type { TimelineEntry } from "../../../src/schema"
import { formatSize } from "../../../src/ui/format"
import {
  entryIsError,
  entryKey,
  entryResultsStatus,
  entrySize,
  entryTiming,
  formatRequestUrl,
} from "../../../src/ui/timeline/formatTimeline"
import { call } from "../backend/noodle"
import { shortMethod } from "../components/Palette"
import type { ResponseActions } from "./BodyActions"
import { EntryDialog } from "./EntryDialog"
import { entryResults, resultsBadge } from "./Results"
import { EntryStatus } from "./Status"
import { spaced } from "./units"

interface History {
  /** The send after which it was read. */
  sent?: unknown
  entries?: TimelineEntry[]
  error?: string
}

/** The saved sends of a request. Reads them again after each send and when the tab opens. */
export function useHistory(
  dir: string,
  id: string,
  sent: unknown,
  shown: boolean,
): History {
  const [history, setHistory] = useState<History>({})
  useEffect(() => {
    let current = true
    call("timeline", { dir, id }).then(
      (entries) => current && setHistory({ sent, entries }),
      (e: Error) => current && setHistory({ sent, error: e.message }),
    )
    return () => {
      current = false
    }
  }, [dir, id, sent, shown])
  return history
}

export function Timeline({
  dir,
  id,
  history: { entries, error },
  environmentColor,
  withKey,
  open,
  onOpen: setOpen,
  onExport,
}: {
  dir: string
  id: string
  history: History
  environmentColor: (name?: string) => string
  withKey: ResponseActions["withKey"]
  /** The entry in the window. */
  open: string | null
  onOpen: (entry: string | null) => void
  onExport: (entry: TimelineEntry) => void
}) {
  const list = useRef<HTMLUListElement>(null)
  // One that still loads must not open when the user comes back later.
  useEffect(() => () => setOpen(null), [])

  if (error)
    return (
      <p className="error" role="alert">
        {error}
      </p>
    )
  if (!entries) return <p className="empty">Loading history…</p>
  if (!entries.length)
    return <p className="empty">Every request you send is listed here.</p>
  const at = entries.findIndex((entry) => entryKey(entry) === open)
  const move = (step: number) => {
    const next = entries[at + step]
    return next && (() => setOpen(entryKey(next)))
  }
  return (
    <div className="scroll history" tabIndex={-1}>
      <ul className="timeline" ref={list}>
        {entries.map((entry) => {
          const key = entryKey(entry)
          return (
            <li key={key}>
              <button aria-haspopup="dialog" onClick={() => setOpen(key)}>
                <Row entry={entry} environmentColor={environmentColor} />
              </button>
            </li>
          )
        })}
      </ul>
      {entries[at] && (
        <EntryDialog
          dir={dir}
          id={id}
          entry={entries[at]}
          environmentColor={environmentColor}
          withKey={withKey}
          onNewer={move(-1)}
          onOlder={move(1)}
          onExport={() => onExport(entries[at]!)}
          onClose={() => {
            flushSync(() => setOpen(null))
            // The one that was shown last, not the one that opened the window.
            list.current?.querySelectorAll("button")[at]?.focus()
          }}
        />
      )}
    </div>
  )
}

function Row({
  entry,
  environmentColor,
}: {
  entry: TimelineEntry
  environmentColor: (name?: string) => string
}) {
  const url = formatRequestUrl(entry)
  // The host is the same in most rows, so the path stands out.
  const [, host, path] = /^\w+:\/\/([^/?#]+)(.*)$/.exec(url) ?? ["", "", url]
  const size = entrySize(entry)
  return (
    <>
      <EntryStatus entry={entry} />
      <span className={`method ${entry.request.method}`}>
        {shortMethod(entry.request.method)}
      </span>
      <span className="address">
        <code title={url}>
          <span className="host">{host}</span>
          {path || "/"}
        </code>
        {entryResultsStatus(entry) === "error" && (
          <small>{resultsBadge(entryResults(entry), "error")}</small>
        )}
      </span>
      <span className="env">
        {entry.envName && (
          <>
            <span
              className="dot"
              style={{ background: environmentColor(entry.envName) }}
            />
            {entry.envName}
          </>
        )}
      </span>
      <span className="size">{size !== null && spaced(formatSize(size))}</span>
      <span className="time">
        {!entryIsError(entry) && spaced(entryTiming(entry))}
      </span>
      <Ago timestamp={entry.timestamp} />
    </>
  )
}

export function Ago({ timestamp }: { timestamp: number }) {
  const ago = relativeTime(timestamp)
  return (
    <time title={new Date(timestamp).toLocaleString()}>
      {ago === "now" ? ago : `${ago} ago`}
    </time>
  )
}
