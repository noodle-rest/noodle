import { useEffect, useState } from "react"
import { formatJson } from "../../src/lang/formatJson"
import type { TimelineBodyRef, TimelineEntry } from "../../src/schema"
import {
  bodyFiletype,
  formatPhase,
  formatSize,
  formatTransferSize,
  responseMetricRows,
  timingWaterfall,
} from "../../src/ui/format"
import {
  buildDetailRequestHeaders,
  entryIsError,
  entryKey,
  entryStatus,
  entryTiming,
  formatRequestUrl,
  relativeTime,
} from "../../src/ui/timeline/formatTimeline"
import { CodeEditor } from "./CodeEditor"
import { call, type SendResult } from "./noodle"
import { Tabs } from "./Tabs"

export const RESPONSE_TABS = [
  "Body",
  "Headers",
  "Results",
  "Network",
  "Timeline",
  "Cookies",
] as const
export type ResponseTab = (typeof RESPONSE_TABS)[number]

export interface Sending {
  id: number
  status?: number
  bytes?: number
}

const FORMAT_LIMIT = 5 * 1024 * 1024
const TRACK = 1000

function Body({
  text,
  headers,
  label = "Response body",
}: {
  text: string
  headers: Record<string, string>
  label?: string
}) {
  const isJson = /^\s*[[{]/.test(text)
  return (
    <CodeEditor
      label={label}
      value={isJson && text.length <= FORMAT_LIMIT ? formatJson(text) : text}
      language={
        text.length > FORMAT_LIMIT
          ? undefined
          : isJson
            ? "json"
            : bodyFiletype(headers) === "xml"
              ? "xml"
              : undefined
      }
    />
  )
}

function HeaderTable({
  title,
  headers,
}: {
  title: string
  headers: { key: string; value: string }[]
}) {
  return (
    <table>
      <caption>{title}</caption>
      <tbody>
        {headers.map(({ key, value }) => (
          <tr key={key}>
            <th scope="row">{key}</th>
            <td>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

const pairs = (headers: Record<string, string>) =>
  Object.entries(headers).map(([key, value]) => ({ key, value }))

const statusClass = (status: number | null) =>
  status === null ? "" : `s${Math.floor(status / 100)}`

export function ResponsePane({
  dir,
  id,
  result,
  failure,
  sending,
  tab,
  onTab,
}: {
  dir: string
  id: string
  result?: SendResult
  failure?: string
  sending?: Sending
  tab: ResponseTab
  onTab: (tab: ResponseTab) => void
}) {
  const response = result?.response
  const [copied, setCopied] = useState(false)
  useEffect(() => setCopied(false), [result])
  const nothingYet = sending
    ? sending.status === undefined
      ? "Sending…"
      : `Receiving… ${sending.status} · ${formatSize(sending.bytes ?? 0)}`
    : "Press Send to see the response."

  return (
    <section className="pane" aria-label="Response">
      <div className="response-bar">
        <Tabs tabs={RESPONSE_TABS} value={tab} onChange={onTab} />
        <div className="meta" role="status">
          {sending ? (
            nothingYet
          ) : response ? (
            <>
              <strong className={statusClass(response.status)}>
                {response.status} {response.statusText}
              </strong>
              <span>{Math.round(response.timeMs)} ms</span>
              <span>
                {formatTransferSize(response.size, response.transfer)}
              </span>
            </>
          ) : null}
        </div>
      </div>
      {failure && (
        <p className="error" role="alert">
          {failure}
        </p>
      )}
      {result?.error && (
        <p
          className={result.status === "cancelled" ? "hint" : "error"}
          role="alert"
        >
          {result.error}
        </p>
      )}
      {result?.warnings.map((warning) => (
        <p className="warning" key={warning}>
          {warning}
        </p>
      ))}
      {tab === "Timeline" ? (
        <Timeline dir={dir} id={id} version={result} />
      ) : tab === "Results" ? (
        <Results execution={result?.execution} />
      ) : tab === "Network" ? (
        <Network result={result} empty={nothingYet} />
      ) : !response ? (
        !result && !failure && <p className="empty">{nothingYet}</p>
      ) : tab === "Headers" ? (
        <div className="scroll">
          <HeaderTable title="Received" headers={pairs(response.headers)} />
          {response.sentHeaders && (
            <HeaderTable title="Sent" headers={pairs(response.sentHeaders)} />
          )}
        </div>
      ) : tab === "Cookies" ? (
        <Cookies response={response} />
      ) : response.bodyKind === "binary" ? (
        <p className="empty">
          Binary response: {response.contentType}, {formatSize(response.size)}.
          This version cannot show or save it.
        </p>
      ) : response.body ? (
        <>
          <div className="toolbar">
            <button
              className="quiet"
              onClick={() =>
                navigator.clipboard
                  .writeText(response.body)
                  .then(() => setCopied(true))
              }
            >
              {copied ? "Copied" : "Copy"}
            </button>
            {response.bodyTruncated && (
              <span className="warning">
                Only the first {formatSize(response.size)} are shown.
              </span>
            )}
          </div>
          <Body text={response.body} headers={response.headers} />
        </>
      ) : (
        <p className="empty">The response has no body.</p>
      )}
    </section>
  )
}

function Cookies({
  response,
}: {
  response: NonNullable<SendResult["response"]>
}) {
  const { sentCookies = [], cookies = [] } = response
  if (!sentCookies.length && !cookies.length)
    return <p className="empty">No cookies were sent or received.</p>
  return (
    <div className="scroll">
      {cookies.length > 0 && (
        <HeaderTable
          title="Received"
          headers={cookies.map((cookie) => ({
            key: cookie.name,
            value: [
              cookie.value,
              cookie.domain && `Domain=${cookie.domain}`,
              cookie.path && `Path=${cookie.path}`,
              cookie.expires && `Expires=${cookie.expires}`,
              cookie.secure && "Secure",
              cookie.httpOnly && "HttpOnly",
              cookie.sameSite && `SameSite=${cookie.sameSite}`,
            ]
              .filter(Boolean)
              .join("; "),
          }))}
        />
      )}
      {sentCookies.length > 0 && (
        <HeaderTable
          title="Sent"
          headers={sentCookies.map(({ name, value }) => ({ key: name, value }))}
        />
      )}
    </div>
  )
}

function Results({ execution }: { execution?: SendResult["execution"] }) {
  const items = [
    ...(execution?.scripts?.results ?? []).map((script) => ({
      passed: script.success,
      name: `${script.phase === "pre" ? "Pre" : "Post"} script (${script.scope})`,
      detail: script.error?.message,
    })),
    ...(execution?.captures?.results ?? []).map((capture) => ({
      passed: capture.success,
      name: `Capture ${capture.variable} from ${capture.expression}`,
      detail: capture.success ? undefined : capture.message,
    })),
    ...(execution?.assertions?.results ?? []).map((assertion) => ({
      passed: assertion.passed,
      name: `${assertion.expression} ${assertion.operator} ${assertion.expected === undefined ? "" : JSON.stringify(assertion.expected)}`,
      detail: assertion.passed ? undefined : assertion.message,
    })),
    ...(execution?.tests?.results ?? []).map((test) => ({
      passed: test.passed,
      name: test.name,
      detail: test.passed ? undefined : test.message,
    })),
    ...(execution?.tests?.errors ?? []).map((error) => ({
      passed: false,
      name: "Test script",
      detail: error.message,
    })),
  ]
  if (!items.length)
    return (
      <p className="empty">
        Checks and scripts of this request show their results here.
      </p>
    )
  return (
    <ul className="scroll results">
      {items.map(({ passed, name, detail }, index) => (
        <li key={index}>
          <strong className={passed ? "s2" : "s4"}>
            {passed ? "Passed" : "Failed"}
          </strong>
          <span>{name}</span>
          {detail && <small>{detail}</small>}
        </li>
      ))}
    </ul>
  )
}

function Network({ result, empty }: { result?: SendResult; empty: string }) {
  if (!result?.network?.length) return <p className="empty">{empty}</p>
  const { response, network } = result
  const phases = response
    ? timingWaterfall(response, TRACK).filter(({ ms }) => ms !== undefined)
    : []
  return (
    <div className="scroll">
      {phases.length > 0 && (
        <div className="waterfall">
          {phases.map(({ label, ms, offset, width }) => (
            <div key={label}>
              <span>{label}</span>
              <span>{formatPhase(ms)}</span>
              <div>
                <i
                  style={{
                    marginLeft: `${(offset / TRACK) * 100}%`,
                    width: `${(width / TRACK) * 100}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
      {response && (
        <HeaderTable
          title="Summary"
          headers={responseMetricRows(response).map(({ label, value }) => ({
            key: label,
            value,
          }))}
        />
      )}
      <table>
        <caption>Events</caption>
        <tbody>
          {network.map((event, index) => (
            <tr key={index} className={event.type === "error" ? "failed" : ""}>
              <th scope="row">{Math.round(event.timeMs)} ms</th>
              <td>{event.message}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Timeline({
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
      (loaded) => current && setEntries(loaded),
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
    <ul className="scroll timeline">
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
                {entry.request.method}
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
      {request.bodyType !== "none" && body(request, "Saved request body", {})}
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
    call("timelineBody", { dir, id, ref }).then(setLoaded, (e: Error) =>
      setError(e.message),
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
      <Body text={text} headers={headers} label={label} />
    </>
  )
}
