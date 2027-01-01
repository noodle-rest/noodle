import { History } from "lucide-react"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { STREAM_EVENT_LIMIT } from "../../../src/executionBounds"
import { responseContentType } from "../../../src/responseBody"
import { formatSize, formatTransferSize } from "../../../src/ui/format"
import type { TimelineEntry } from "../../../src/schema"
import type { SendResult } from "../backend/noodle"
import { Tabs } from "../components/Tabs"
import type { ActionName } from "../keyboard/keys"
import type { TellValue } from "./checkValue"
import { Cookies, JarProblem } from "./Cookies"
import { BodyActions, TabActions, type ResponseActions } from "./BodyActions"
import { Failure } from "./Failure"
import { failureOf } from "./failureReason"
import { FileBody } from "./FileBody"
import { HeaderTable, pairs } from "./HeaderTable"
import { Network } from "./Network"
import { ResponseBody } from "./ResponseBody"
import { nothingRan, resultGroups, Results, resultsBadge } from "./Results"
import type { Sending } from "./sending"
import { isStream } from "./stream"
import { StreamList } from "./StreamList"
import { VisualBody } from "./VisualBody"
import { elapsed, spaced } from "./units"
import { Status } from "./Status"
import { Timeline, useHistory } from "./Timeline"
import { Tip } from "./Tip"

export const RESPONSE_TABS = [
  "Body",
  "Headers",
  "Network",
  "Cookies",
  "Results",
  "Timeline",
] as const
export type ResponseTab = (typeof RESPONSE_TABS)[number]
export const RESPONSE_JUMPS: Record<ResponseTab, string> = {
  Body: "r",
  Headers: "e",
  Network: "n",
  Timeline: "l",
  Cookies: "k",
  Results: "i",
}

export function ResponsePane({
  hidden,
  dir,
  id,
  result,
  failure,
  sentIn,
  sending,
  tab,
  responseActions,
  environment,
  environmentColor,
  keyFor,
  onTab,
  onSend,
  onEnvironment,
  onVariable,
  onFix,
  onOpenJar,
  entry,
  onEntry,
  picked,
  onPick,
  onExportEntry,
  onValue,
}: {
  /** The other pane fills the space of both. */
  hidden: boolean
  dir: string
  id: string
  result?: SendResult
  failure?: string
  /** The environment of the last send. */
  sentIn?: string
  sending?: Sending
  tab: ResponseTab
  responseActions: ResponseActions
  environment?: string
  environmentColor: (name?: string) => string
  keyFor: (name: ActionName) => string | undefined
  onTab: (tab: ResponseTab) => void
  onSend: () => void
  onEnvironment: () => void
  onVariable: (name: string) => void
  /** Opens a file that noodle cannot read. */
  onFix: (file: string) => void
  onOpenJar: () => void
  /** The entry of the Timeline in the window. */
  entry: string | null
  onEntry: (entry: string | null) => void
  /** Those of it to compare. */
  picked: string[]
  onPick: (picked: string[]) => void
  onExportEntry: (entry: TimelineEntry) => void
  /** Gets the value at the cursor of a JSON body, for its checks. */
  onValue?: TellValue
}) {
  const { view, query } = responseActions
  const partial = sending?.response
  const response = partial ?? result?.response
  const error = failure ?? result?.error
  const cancelled = result?.status === "cancelled"
  const results = resultGroups(result?.execution)
  const history = useHistory(dir, id, result, tab === "Timeline")
  /** To see whether this one takes longer. */
  const last = history.entries?.find(
    (entry) => entry.response && !entry.cancelled,
  )?.response
  // They stay during a send and change together after it, so the tabs do not move.
  const badges = useRef<Partial<Record<ResponseTab, ReactNode>>>({})
  const cookieCount =
    (response?.cookies?.length ?? 0) + (response?.sentCookies?.length ?? 0)
  if (!sending && history.sent === result)
    badges.current = {
      Headers: response && Object.keys(response.headers).length,
      Timeline: history.entries?.length,
      // The tab says what went wrong, so the others show that there is something.
      Cookies:
        result?.cookieProblem && result.cookieProblem !== "unencrypted" ? (
          <span className="s5" role="img" aria-label="Cookie jar problem">
            {cookieCount || "!"}
          </span>
        ) : (
          cookieCount
        ),
      Results: resultsBadge(results, result?.executionStatus),
    }
  const showsText =
    tab === "Body" && !!response?.body && response.bodyKind !== "binary"
  /** The whole tab says why there is no response, unless it has something to show. */
  const explains =
    !!error &&
    !response &&
    (tab === "Network"
      ? !result?.network?.length
      : tab === "Results"
        ? nothingRan(results)
        : tab !== "Timeline")
  const isEmpty =
    !sending &&
    !result &&
    !failure &&
    (tab !== "Timeline" || history.entries?.length === 0)
  // A check reads the whole body as one JSON value.
  const checks =
    !partial &&
    !cancelled &&
    !!response &&
    !response.bodyTruncated &&
    !isStream(response.headers)
      ? onValue
      : undefined
  const showsBody = tab === "Body" && !!(response?.file || response?.body)
  // In the bar of the buttons, so that the tabs have all of their line.
  const actions: ResponseActions = {
    ...responseActions,
    before: (
      <div className="status" role="status">
        {partial ? (
          <>
            <Status code={partial.status} text={partial.statusText} />
            <span>
              <i className="live" />
              Receiving {spaced(formatSize(sending.bytes ?? 0))} <span>in</span>{" "}
              <Clock start={sending.start} />
            </span>
          </>
        ) : sending ? (
          <>
            <strong>Sending</strong>
            <span>
              <Clock start={sending.start} />
              {last && <span> · last time {elapsed(last.timeMs)}</span>}
            </span>
          </>
        ) : response ? (
          <>
            <Status code={response.status} text={response.statusText} />
            <span>
              {spaced(formatTransferSize(response.size, response.transfer))}{" "}
              <span>in</span> {elapsed(response.timeMs)}
            </span>
            {cancelled ? (
              <span className="warning">Cancelled</span>
            ) : (
              responseContentType(response.headers) === "text/event-stream" && (
                <span className="closed">Closed</span>
              )
            )}
          </>
        ) : null}
      </div>
    ),
  }
  const nothingYet = sending ? <Waiting /> : <Tip key={tab} keyFor={keyFor} />

  return (
    <section
      className="pane"
      data-pane="response"
      aria-label="Response"
      inert={hidden}
      tabIndex={-1}
    >
      <div className="head">
        <Tabs
          tabs={RESPONSE_TABS.filter((name) => name !== "Timeline")}
          jumps={RESPONSE_JUMPS}
          value={tab}
          onChange={onTab}
          badges={badges.current}
        />
        <Tabs
          tabs={["Timeline"]}
          icon={History}
          jumps={RESPONSE_JUMPS}
          value={tab}
          onChange={onTab}
          badges={badges.current}
        />
      </div>
      {error && !explains && (
        <p className={cancelled ? "hint" : "error"} role="alert">
          {failureOf(error).title}
        </p>
      )}
      {result?.warnings.map((warning) => (
        <p className="warning" key={warning}>
          {warning}
        </p>
      ))}
      {showsText && response.bodyTruncated && (
        <p className="warning">
          Only the first{" "}
          {(response.events?.length ?? 0) >= STREAM_EVENT_LIMIT
            ? `${STREAM_EVENT_LIMIT.toLocaleString("en-US")} events`
            : spaced(formatSize(response.size))}{" "}
          are shown. To save all of it: <code>noodle request run --output</code>
        </p>
      )}
      {explains && tab === "Cookies" && result?.cookieProblem && (
        <div className="problem">
          <JarProblem problem={result.cookieProblem} onOpenJar={onOpenJar} />
        </div>
      )}
      {explains ? (
        <Failure
          error={error}
          cancelled={cancelled}
          environment={sentIn}
          isActive={sentIn === environment}
          keyFor={keyFor}
          onSend={onSend}
          onEnvironment={onEnvironment}
          onVariable={onVariable}
          onFix={onFix}
        />
      ) : isEmpty ? (
        nothingYet
      ) : tab === "Timeline" ? (
        <Timeline
          dir={dir}
          id={id}
          history={history}
          environmentColor={environmentColor}
          withKey={responseActions.withKey}
          open={entry}
          onOpen={onEntry}
          picked={picked}
          onPick={onPick}
          onExport={onExportEntry}
        />
      ) : tab === "Results" ? (
        <Results groups={results} />
      ) : tab === "Network" ? (
        // Its times come with the end of the response.
        <Network
          result={partial ? { network: partial.network } : result}
          empty={nothingYet}
        />
      ) : !response ? (
        nothingYet
      ) : tab === "Headers" ? (
        <div className="scroll names" tabIndex={-1}>
          <HeaderTable title="Received" headers={pairs(response.headers)} />
          {response.sentHeaders && (
            <HeaderTable title="Sent" headers={pairs(response.sentHeaders)} />
          )}
        </div>
      ) : tab === "Cookies" ? (
        <Cookies
          response={response}
          problem={partial ? undefined : result?.cookieProblem}
          onOpenJar={onOpenJar}
        />
      ) : showsBody ? (
        <>
          {response.file?.details ? (
            <FileBody dir={dir} id={id} response={response} view={view} />
          ) : view.visual ? (
            <VisualBody
              response={response}
              actions={actions}
              onValue={checks}
            />
          ) : view.list ? (
            <StreamList
              response={response}
              actions={actions}
              live={!!partial}
              complete={!partial && !cancelled && !response.bodyTruncated}
            />
          ) : (
            <ResponseBody
              text={query?.text ?? view.text!}
              raw={query?.text ?? response.body}
              headers={response.headers}
              onValue={query?.text === undefined ? checks : undefined}
              onCheck={responseActions.check}
              follow={
                !!partial &&
                query?.text === undefined &&
                isStream(response.headers)
              }
            />
          )}
          {!view.list && !view.visual && (
            <BodyActions response={response} actions={actions} />
          )}
        </>
      ) : partial ? (
        nothingYet
      ) : (
        <p className="empty">The response has no body.</p>
      )}
      {!showsBody && (
        <TabActions
          actions={actions}
          // An empty tab has no buttons.
          onOpenJar={
            tab === "Cookies" && responseActions.tab ? onOpenJar : undefined
          }
        />
      )}
    </section>
  )
}

/** How long a request already takes. A screen reader would read every change. */
function Clock({ start }: { start: number }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(timer)
  }, [])
  const seconds = Math.max(0, now - start) / 1000
  return (
    <time aria-hidden>
      {seconds < 60
        ? `${seconds.toFixed(1)} s`
        : `${Math.floor(seconds / 60)} min ${Math.floor(seconds % 60)} s`}
    </time>
  )
}

function Waiting() {
  return (
    <div className="empty">
      <span className="spinner" />
      Waiting for the response
    </div>
  )
}
