import { useEffect, useState } from "react"
import { relativeTime } from "../../../src/format"
import type { TimelineBodyRef, TimelineEntry } from "../../../src/schema"
import {
  buildDetailRequestHeaders,
  entryIsError,
  entryKey,
  entryStatus,
  entryTiming,
  formatRequestUrl,
  requestBodyNotSaved,
  requestBodyText,
} from "../../../src/ui/timeline/formatTimeline"
import { call } from "../backend/noodle"
import { shortMethod } from "../components/Palette"
import { HeaderTable, pairs } from "./HeaderTable"
import { ResponseBody } from "./ResponseBody"
import { statusClass } from "./Status"

export function Timeline({
  dir,
  id,
  version,
}: {
  dir: string
  id: string
  /** Changes after each send. */
  version: unknown
}) {
  const [entries, setEntries] = useState<TimelineEntry[] | null>(null)
  const [error, setError] = useState("")
  const [open, setOpen] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    call("timeline", { dir, id }).then(
      (loaded) => {
        if (!current) return
        setEntries(loaded)
        setError("")
      },
      (e: Error) => current && setError(e.message),
    )
    return () => {
      current = false
    }
  }, [dir, id, version])

  if (error)
    return (
      <p className="error" role="alert">
        {error}
      </p>
    )
  if (!entries) return <p className="empty">Loading history…</p>
  if (!entries.length)
    return <p className="empty">Every request you send is listed here.</p>
  return (
    <ul className="scroll timeline" tabIndex={-1}>
      {entries.map((entry) => {
        const key = entryKey(entry)
        const status = entryStatus(entry)
        return (
          <li key={key}>
            <button
              aria-expanded={open === key}
              onClick={() => setOpen(open === key ? null : key)}
            >
              <span className={`method ${entry.request.method}`}>
                {shortMethod(entry.request.method)}
              </span>
              <strong
                className={entryIsError(entry) ? "s4" : statusClass(status)}
              >
                {entryIsError(entry) ? "ERR" : (status ?? "---")}
              </strong>
              <code>{formatRequestUrl(entry)}</code>
              <span>{entry.envName}</span>
              <span>{entryIsError(entry) ? "" : entryTiming(entry)}</span>
              <time title={new Date(entry.timestamp).toLocaleString()}>
                {relativeTime(entry.timestamp)}
              </time>
            </button>
            {open === key && <EntryDetails dir={dir} id={id} entry={entry} />}
          </li>
        )
      })}
    </ul>
  )
}

function EntryDetails({
  dir,
  id,
  entry: { request, response, error },
}: {
  dir: string
  id: string
  entry: TimelineEntry
}) {
  const body = (
    source: {
      body?: string
      bodyRef?: TimelineBodyRef
      bodyTruncated?: boolean
    },
    label: string,
    headers: Record<string, string>,
  ) => <SavedBody {...{ dir, id, label, headers }} source={source} />
  return (
    <div className="details">
      {error && <p className="error">{error.message}</p>}
      <HeaderTable
        title="Request headers"
        headers={buildDetailRequestHeaders(
          request.auth,
          request.headers,
          response?.timings?.legs ? null : response?.sentHeaders,
        )}
      />
      {requestBodyNotSaved(request) ? (
        <p className="hint">The request body was not saved.</p>
      ) : (
        request.bodyType !== "none" &&
        body(
          { ...request, body: requestBodyText(request) },
          "Saved request body",
          {},
        )
      )}
      {response && (
        <>
          <HeaderTable
            title="Response headers"
            headers={pairs(response.headers)}
          />
          {response.bodyKind === "binary" ? (
            <p className="hint">The binary body was not kept.</p>
          ) : (
            body(response, "Saved response body", response.headers)
          )}
        </>
      )}
    </div>
  )
}

function SavedBody({
  dir,
  id,
  source,
  label,
  headers,
}: {
  dir: string
  id: string
  source: { body?: string; bodyRef?: TimelineBodyRef; bodyTruncated?: boolean }
  label: string
  headers: Record<string, string>
}) {
  const { bodyRef: ref } = source
  const [loaded, setLoaded] = useState<string>()
  const [error, setError] = useState("")
  useEffect(() => {
    if (!ref) return
    call("timelineBody", { dir, id, ref }).then(
      (text) => {
        setLoaded(text)
        setError("")
      },
      (e: Error) => setError(e.message),
    )
  }, [dir, id, ref])
  const text = ref ? loaded : source.body
  if (error) return <p className="error">{error}</p>
  if (!text) return null
  return (
    <>
      <h3>{label}</h3>
      {source.bodyTruncated && (
        <p className="warning">This body was cut off when it was saved.</p>
      )}
      <ResponseBody text={text} headers={headers} label={label} />
    </>
  )
}
