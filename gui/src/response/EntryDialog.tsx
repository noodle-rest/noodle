import { useEffect, useRef, useState } from "react"
import type { TimelineBodyRef, TimelineEntry } from "../../../src/schema"
import { formatTransferSize } from "../../../src/ui/format"
import {
  buildDetailRequestHeaders,
  entryKey,
  entryResultsStatus,
  formatRequestUrl,
  requestBodyNotSaved,
  requestBodyText,
} from "../../../src/ui/timeline/formatTimeline"
import { call } from "../backend/noodle"
import { Dialog } from "../components/Dialog"
import { shortMethod } from "../components/Palette"
import { Tabs } from "../components/Tabs"
import { formatBody } from "./formatBody"
import { HeaderTable, pairs } from "./HeaderTable"
import { Network } from "./Network"
import { ResponseBody } from "./ResponseBody"
import { entryResults, Results, resultsBadge } from "./Results"
import { EntryStatus } from "./Status"
import { spaced } from "./units"

const TABS = ["Response", "Request", "Headers", "Results", "Network"] as const
type Tab = (typeof TABS)[number]

interface SavedText {
  body?: string
  bodyRef?: TimelineBodyRef
  bodyTruncated?: boolean
}

/** One request of the history, with what came back. */
export function EntryDialog({
  dir,
  id,
  entry,
  environmentColor,
  onNewer,
  onOlder,
  onClose,
}: {
  dir: string
  id: string
  entry: TimelineEntry
  environmentColor: (name?: string) => string
  /** Without it, there is no newer one. */
  onNewer?: () => void
  onOlder?: () => void
  onClose: () => void
}) {
  const { request, response, error, envName } = entry
  const [tab, setTab] = useState<Tab>("Response")
  const [copied, setCopied] = useState("")
  const content = useRef<HTMLDivElement>(null)
  const key = `${entryKey(entry)} ${tab}`
  const results = entryResults(entry)
  const source: SavedText | undefined =
    tab === "Request"
      ? // Older entries can hold a body that was not sent.
        request.bodyType === "none"
        ? undefined
        : { ...request, body: requestBodyText(request) }
      : tab === "Response"
        ? response
        : undefined
  const saved = useSavedText(dir, id, source)
  // For the keys that scroll. After the dialog, which focuses its first button.
  useEffect(() => {
    setCopied("")
    const scroll = content.current!.querySelector<HTMLElement>(
      ".scroll, .cm-scroller",
    )
    ;(scroll ?? content.current!).focus()
  }, [key, saved.loading])

  const headers = [
    { title: "Received", headers: pairs(response?.headers ?? {}) },
    {
      title: "Sent",
      headers: buildDetailRequestHeaders(
        request.auth,
        request.headers,
        // After a redirect, the sent headers belong to another request.
        response?.timings?.legs ? null : response?.sentHeaders,
      ),
    },
  ].filter(({ headers }) => headers.length)

  const copy = (what: string, text: string | undefined) => () => {
    if (text)
      navigator.clipboard.writeText(text).then(
        () => setCopied(what),
        () => setCopied(""),
      )
  }
  const copyHeaders = copy(
    "headers",
    tab === "Headers"
      ? headers
          .map(({ title, headers }) =>
            [title, ...headers.map((it) => `${it.key}: ${it.value}`)].join(
              "\n",
            ),
          )
          .join("\n\n")
      : undefined,
  )
  const copyBody = copy("body", saved.text)
  const turn = (step: number) => () =>
    setTab(TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length]!)

  const savedHeaders = (tab === "Response" && response?.headers) || {}
  const body = saved.error ? (
    <p className="error">{saved.error}</p>
  ) : tab === "Request" && requestBodyNotSaved(request) ? (
    <p className="empty">The request body was not saved.</p>
  ) : tab === "Response" && response?.bodyKind === "binary" ? (
    <p className="empty">The binary body was not kept.</p>
  ) : saved.text ? (
    <>
      {source?.bodyTruncated && (
        <p className="warning">This body was cut off when it was saved.</p>
      )}
      <ResponseBody
        // Its scrolling and folds belong to one body.
        key={key}
        text={formatBody(saved.text, savedHeaders) ?? saved.text}
        raw={saved.text}
        headers={savedHeaders}
        label={`Saved ${tab.toLowerCase()} body`}
      />
    </>
  ) : saved.loading ? null : (
    <p className="empty">The {tab.toLowerCase()} has no body.</p>
  )

  return (
    <Dialog
      title={new Date(entry.timestamp).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "medium",
      })}
      className="entry"
      onClose={onClose}
      keys={{
        arrowup: () => onNewer?.(),
        arrowdown: () => onOlder?.(),
        arrowleft: turn(-1),
        arrowright: turn(1),
        h: copyHeaders,
        b: copyBody,
      }}
      note={
        <>
          <div>
            <button
              type="button"
              className="btn"
              disabled={!onNewer}
              onClick={onNewer}
            >
              <kbd>↑</kbd>Newer
            </button>
            <button
              type="button"
              className="btn"
              disabled={!onOlder}
              onClick={onOlder}
            >
              <kbd>↓</kbd>Older
            </button>
          </div>
          <button
            type="button"
            className="btn"
            disabled={tab !== "Headers" || !headers.length}
            onClick={copyHeaders}
          >
            <kbd>H</kbd>
            {copied === "headers" ? "Copied" : "Copy headers"}
          </button>
          <button
            type="button"
            className="btn"
            disabled={!saved.text}
            onClick={copyBody}
          >
            <kbd>B</kbd>
            {copied === "body" ? "Copied" : "Copy body"}
          </button>
        </>
      }
    >
      <div className="summary">
        <EntryStatus entry={entry} />
        <span className={`method ${request.method}`}>
          {shortMethod(request.method)}
        </span>
        <code>{formatRequestUrl(entry)}</code>
        {envName && (
          <span className="env">
            <span
              className="dot"
              style={{ background: environmentColor(envName) }}
            />
            {envName}
          </span>
        )}
        {response && (
          <span>
            {spaced(formatTransferSize(response.size, response.transfer))} in{" "}
            {Math.round(response.timeMs)} ms
          </span>
        )}
      </div>
      {error && (
        <p className={entry.cancelled ? "hint" : "error"}>{error.message}</p>
      )}
      <Tabs
        tabs={TABS}
        value={tab}
        onChange={setTab}
        badges={{
          Results: resultsBadge(results, entryResultsStatus(entry)),
        }}
      />
      <div className="pane" ref={content} tabIndex={-1}>
        {tab === "Results" ? (
          <Results groups={results} />
        ) : tab === "Network" ? (
          <Network
            result={entry}
            empty={
              <p className="empty">
                The network details of this request were not saved.
              </p>
            }
          />
        ) : tab === "Headers" ? (
          <div className="scroll names" tabIndex={-1} key={key}>
            {headers.map((group) => (
              <HeaderTable key={group.title} {...group} />
            ))}
            {!headers.length && <p className="empty">No headers were saved.</p>}
          </div>
        ) : tab === "Response" && !response ? (
          <p className="empty">There was no response.</p>
        ) : (
          body
        )}
      </div>
    </Dialog>
  )
}

/** Large bodies are in files of their own. */
function useSavedText(
  dir: string,
  id: string,
  source?: SavedText,
): { text?: string; error?: string; loading?: boolean } {
  const ref = source?.bodyRef
  const [loaded, setLoaded] = useState<{
    file: string
    text?: string
    error?: string
  }>()
  useEffect(() => {
    if (!ref) return
    let current = true
    const { file } = ref
    call("timelineBody", { dir, id, ref }).then(
      (text) => current && setLoaded({ file, text }),
      (e: Error) => current && setLoaded({ file, error: e.message }),
    )
    return () => {
      current = false
    }
  }, [dir, id, ref?.file])
  if (!ref) return { text: source?.body }
  return loaded?.file === ref.file ? loaded : { loading: true }
}
