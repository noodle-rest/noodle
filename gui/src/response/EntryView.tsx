import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { flushSync } from "react-dom"
import type { TimelineBodyRef, TimelineEntry } from "../../../src/schema"
import { parseSseBody } from "../../../src/sse"
import {
  buildDetailRequestHeaders,
  entryKey,
  entryResultsStatus,
  requestBodyNotSaved,
  requestBodyText,
} from "../../../src/ui/timeline/formatTimeline"
import { call } from "../backend/noodle"
import { ErrorMessage, Message } from "../components/Message"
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
import {
  entryResults,
  Results,
  resultsBadge,
  resultsText,
  type Origin,
  type Place,
} from "./Results"
import { isStream } from "./stream"
import { StreamList } from "./StreamList"
import { useJsonPath } from "./useJsonPath"
import { VisualBody } from "./VisualBody"
import type { TabText } from "./tabText"

/** Not a new one each time, for the memos. */
export const ENTRY_TABS = [
  "Response",
  "Request",
  "Headers",
  "Results",
  "Network",
] as const
export type EntryTab = (typeof ENTRY_TABS)[number]

interface SavedText {
  body?: string
  bodyRef?: TimelineBodyRef
  bodyTruncated?: boolean
}

/** The parts of a request that was sent, and of what came back, as tabs. */
export function EntryView({
  dir,
  id,
  entry,
  tab,
  onTab,
  withKey,
  cutOff,
  failure,
  resultsOmitted,
  takesFocus,
  status,
  buttons,
  placeOf,
}: {
  dir: string
  id: string
  entry: TimelineEntry
  tab: EntryTab
  onTab: (tab: EntryTab) => void
  withKey: ResponseActions["withKey"]
  /** What to say of a body without its end. */
  cutOff: string
  /** Why there is no response, unless it shows elsewhere. */
  failure?: string
  /** Whether the run was too long to keep what its checks said. */
  resultsOmitted?: boolean
  /** Whether what shows gets the focus. */
  takesFocus?: boolean
  /** Beside the tabs. */
  status?: ReactNode
  /** Before those of each tab. */
  buttons?: ReactNode
  /** Where a failure of its checks is written. */
  placeOf?: (origin: Origin) => Place | undefined
}) {
  const { request, response } = entry
  const [copied, setCopied] = useCopied<ActionName>()
  /** For each body, whether its list or Visual view was chosen, or its text. */
  const [chosen, setChosen] = useState<Partial<Record<EntryTab, boolean>>>({})
  /** The bodies whose text shows as it came. */
  const [raw, setRaw] = useState<Partial<Record<EntryTab, boolean>>>({})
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
  // For the keys that scroll. After a dialog, which focuses its first button.
  // Also when the view changes, which removes what had the focus.
  useEffect(() => {
    setCopied(undefined)
    if (!takesFocus) return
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
    before: buttons,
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
  const showsBody =
    (tab === "Response" || tab === "Request") &&
    !!text &&
    !(tab === "Request" && requestBodyNotSaved(request)) &&
    !(tab === "Response" && response?.bodyKind === "binary")
  const body = saved.error ? (
    <ErrorMessage text={saved.error} />
  ) : tab === "Request" && requestBodyNotSaved(request) ? (
    <p className="empty">The request body was not saved.</p>
  ) : tab === "Response" && response?.bodyKind === "binary" ? (
    <p className="empty">The binary body was not kept.</p>
  ) : showsBody ? (
    <>
      {source?.bodyTruncated && <Message warning title={cutOff} />}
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
    <p className="empty">
      {source?.bodyTruncated ? cutOff : `The ${tab.toLowerCase()} has no body.`}
    </p>
  )

  return (
    <>
      <div className="head">
        <Tabs
          tabs={ENTRY_TABS}
          value={tab}
          onChange={onTab}
          badges={{
            Headers: response && Object.keys(response.headers).length,
            Results: resultsBadge(results, entryResultsStatus(entry)),
          }}
        />
        {status}
      </div>
      <div className="pane" ref={content} tabIndex={-1}>
        {tab === "Results" && resultsOmitted ? (
          <p className="empty">
            <strong>The results of this request were not kept</strong>
            {failure && <span className="reason">{failure}</span>}
          </p>
        ) : tab === "Results" ? (
          <Results groups={results} placeOf={placeOf} />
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
          <p className="empty">
            {failure ? (
              <>
                <strong>There was no response</strong>
                <span className="reason">{failure}</span>
              </>
            ) : (
              "There was no response."
            )}
          </p>
        ) : (
          body
        )}
        {!showsBody && <TabActions actions={actions} />}
      </div>
    </>
  )
}

/** Large bodies are in files of their own. */
export function useSavedText(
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
