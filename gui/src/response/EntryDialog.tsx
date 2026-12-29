import { useEffect, useMemo, useRef, useState } from "react"
import { flushSync } from "react-dom"
import type { TimelineBodyRef, TimelineEntry } from "../../../src/schema"
import { parseSseBody } from "../../../src/sse"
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
import { ErrorMessage, Message } from "../components/Message"
import { shortMethod } from "../components/Palette"
import { Tabs } from "../components/Tabs"
import { useCopied } from "../components/useCopied"
import { searchEditor } from "../editor/CodeEditor"
import type { ActionName } from "../keyboard/keys"
import { BodyActions, TabActions, type ResponseActions } from "./BodyActions"
import { bodyView, isRich } from "./bodyView"
import { formatBody } from "./formatBody"
import { HeaderTable, pairs, tableText } from "./HeaderTable"
import { Network, networkText } from "./Network"
import { ResponseBody } from "./ResponseBody"
import { entryResults, Results, resultsBadge, resultsText } from "./Results"
import { EntryStatus } from "./Status"
import { isStream } from "./stream"
import { StreamList } from "./StreamList"
import { useJsonPath } from "./useJsonPath"
import { VisualBody } from "./VisualBody"
import type { TabText } from "./tabText"
import { spaced } from "./units"

/** Not a new one each time, for the memos. */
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
  withKey,
  onNewer,
  onOlder,
  onClose,
}: {
  dir: string
  id: string
  entry: TimelineEntry
  environmentColor: (name?: string) => string
  withKey: ResponseActions["withKey"]
  /** Without it, there is no newer one. */
  onNewer?: () => void
  onOlder?: () => void
  onClose: () => void
}) {
  const { request, response, error, envName } = entry
  const [tab, setTab] = useState<Tab>("Response")
  const [copied, setCopied] = useCopied<ActionName>()
  /** For each body, whether its list or Visual view was chosen, or its text. */
  const [chosen, setChosen] = useState<Partial<Record<Tab, boolean>>>({})
  /** The bodies whose text shows as it came. */
  const [raw, setRaw] = useState<Partial<Record<Tab, boolean>>>({})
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

  // Without any, still an object of its own: the filter and the open rows go by it.
  const noHeaders = useMemo<Record<string, string>>(() => ({}), [request])
  const savedHeaders = (tab === "Response" && response?.headers) || noHeaders
  const { text = "" } = saved
  const formatted = useMemo(
    () => formatBody(text, savedHeaders),
    [text, savedHeaders],
  )
  const shown = useMemo(
    () => ({
      body: text,
      headers: savedHeaders,
      size: text.length,
      // The history only has the text of a stream.
      ...(isStream(savedHeaders) && { events: parseSseBody(text) }),
    }),
    [text, savedHeaders],
  )
  const view = bodyView(shown, {
    formatted,
    chosen: chosen[tab],
    raw: raw[tab],
  })
  const isPart = !!entry.cancelled || !!source?.bodyTruncated
  const query = useJsonPath(
    view.list || view.visual ? undefined : shown,
    isPart,
  )
  // For the keys that scroll. After the dialog, which focuses its first button.
  // Also when the view changes, which removes what had the focus.
  useEffect(() => {
    setCopied(undefined)
    const scroll = content.current!.querySelector<HTMLElement>(
      ".scroll, .cm-scroller",
    )
    ;(scroll ?? content.current!).focus()
  }, [key, saved.loading, view.list, view.visual])
  const copy = (text: string) =>
    navigator.clipboard.writeText(text).then(
      () => setCopied("response_copy_body"),
      () => setCopied(undefined),
    )
  const tabText: TabText | undefined =
    tab === "Headers" && headers.length
      ? { what: "headers", text: () => tableText(headers) }
      : tab === "Results" && results.length
        ? { what: "results", text: () => resultsText(results) }
        : tab === "Network" && entry.network?.length
          ? { what: "network details", text: () => networkText(entry) }
          : undefined
  const actions: ResponseActions = {
    view,
    query,
    isRequest: tab === "Request",
    tab: tabText,
    copied,
    run: {
      copy: () => void copy(query?.text ?? text),
      copyTab: () => void copy(tabText!.text()),
      switchView: () => {
        flushSync(() => setChosen({ ...chosen, [tab]: isRich(view.other) }))
        // The arrows move in the rows, not to the next entry.
        content.current!.querySelector<HTMLElement>(".stream-list")?.focus()
      },
      switchFormat:
        view.visual || query?.text !== undefined
          ? undefined
          : () => setRaw({ ...raw, [tab]: !raw[tab] }),
      // Only a response that was just received has a file.
      save: () => {},
      open: () => {},
      copyDetails: () => {},
    },
    withKey,
  }
  const turn = (step: number) => () =>
    setTab(TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length]!)

  const body = saved.error ? (
    <ErrorMessage text={saved.error} />
  ) : tab === "Request" && requestBodyNotSaved(request) ? (
    <p className="empty">The request body was not saved.</p>
  ) : tab === "Response" && response?.bodyKind === "binary" ? (
    <p className="empty">The binary body was not kept.</p>
  ) : text ? (
    <>
      {source?.bodyTruncated && (
        <Message warning title="This body was cut off when it was saved" />
      )}
      {view.list ? (
        <StreamList
          key={key}
          response={shown}
          actions={actions}
          live={false}
          complete={!isPart}
        />
      ) : view.visual ? (
        <VisualBody response={shown} actions={actions} />
      ) : (
        <>
          <ResponseBody
            // Its scrolling and folds belong to one body.
            key={key}
            text={query?.text ?? view.text!}
            raw={query?.text ?? text}
            headers={savedHeaders}
            label={`Saved ${tab.toLowerCase()} body`}
          />
          <BodyActions
            response={shown}
            actions={actions}
            onSearch={() => searchEditor(content.current!)}
          />
        </>
      )}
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
      }}
      note={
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
          Headers: response && Object.keys(response.headers).length,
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
        <TabActions actions={actions} />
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
