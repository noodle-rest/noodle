import { Check, Minus, Send, TriangleAlert, X } from "lucide-react"
import { useEffect, useState, type ReactNode } from "react"
import { formatJson } from "../../src/lang/formatJson"
import type { TimelineBodyRef, TimelineEntry } from "../../src/schema"
import {
  bodyFiletype,
  formatPhase,
  formatSize,
  formatTransferSize,
  networkEventColor,
  responseMetricRows,
  timingWaterfall,
} from "../../src/ui/format"
import { relativeTime } from "../../src/format"
import {
  buildDetailRequestHeaders,
  entryIsError,
  entryKey,
  entryStatus,
  entryTiming,
  formatRequestUrl,
  requestBodyNotSaved,
  requestBodyText,
} from "../../src/ui/timeline/formatTimeline"
import { CodeEditor } from "./CodeEditor"
import { call, type SendResult } from "./noodle"
import { shortMethod } from "./Palette"
import { keyLabel } from "./keys"
import { Tabs } from "./Tabs"

export const RESPONSE_TABS = [
  "Body",
  "Headers",
  "Network",
  "Timeline",
  "Cookies",
  "Results",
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
  titleHidden,
  headers,
}: {
  title: string
  titleHidden?: boolean
  headers: { key: string; value: string }[]
}) {
  return (
    <table aria-label={title}>
      {!titleHidden && <caption>{title}</caption>}
      <tbody>
        {headers.map(({ key, value }, index) => (
          // Two cookies can have the same name.
          <tr key={index}>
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
  onSend,
  onEnvironment,
}: {
  dir: string
  id: string
  result?: SendResult
  failure?: string
  sending?: Sending
  tab: ResponseTab
  onTab: (tab: ResponseTab) => void
  onSend: () => void
  onEnvironment: () => void
}) {
  const response = result?.response
  const error = failure ?? result?.error
  const cancelled = result?.status === "cancelled"
  const results = resultItems(result?.execution)
  const failed = results.filter(({ passed }) => passed === false).length
  const passed = results.filter((item) => item.passed).length
  const showsText =
    tab === "Body" && !!response?.body && response.bodyKind !== "binary"
  const nothingYet = sending ? (
    <Waiting />
  ) : (
    <div className="empty">
      <Send size={22} />
      Send the request to see its response
      <kbd>{keyLabel("ctrl+return")}</kbd>
    </div>
  )

  return (
    <section
      className="pane"
      data-pane="response"
      aria-label="Response"
      tabIndex={-1}
    >
      <div className="head">
        <Tabs
          tabs={RESPONSE_TABS}
          jumps={RESPONSE_JUMPS}
          value={tab}
          onChange={onTab}
          badges={{
            Results: {
              success: (
                <span>
                  <Check aria-label="Passed" /> {passed}
                </span>
              ),
              error: (
                <span className="s4">
                  <X aria-label="Failed" /> {failed}
                </span>
              ),
              warning: (
                <span>
                  <Minus aria-label="Not run" /> {passed || ""}
                </span>
              ),
              none: undefined,
            }[result?.executionStatus ?? "none"],
          }}
        />
        <div className="status" role="status">
          {sending?.status !== undefined ? (
            <>
              <Status code={sending.status} />
              <span>Receiving {formatSize(sending.bytes ?? 0)}</span>
            </>
          ) : response ? (
            <>
              <Status code={response.status} text={response.statusText} />
              <span>
                {formatTransferSize(response.size, response.transfer)} in{" "}
                {Math.round(response.timeMs)}ms
              </span>
              {cancelled && <span className="warning">Cancelled</span>}
            </>
          ) : null}
        </div>
      </div>
      {error && (response || !NEEDS_RESPONSE.includes(tab)) && (
        <p className={cancelled ? "hint" : "error"} role="alert">
          {error}
        </p>
      )}
      {result?.warnings.map((warning) => (
        <p className="warning" key={warning}>
          {warning}
        </p>
      ))}
      {showsText && response.bodyTruncated && (
        <p className="warning">
          Only the first {formatSize(response.size)} are shown.
        </p>
      )}
      {tab === "Timeline" ? (
        <Timeline dir={dir} id={id} version={result} />
      ) : tab === "Results" ? (
        <Results items={results} />
      ) : tab === "Network" ? (
        <Network result={result} empty={nothingYet} />
      ) : !response ? (
        error ? (
          <div className="empty" role="alert">
            {!cancelled && <TriangleAlert size={24} />}
            <strong>{cancelled ? "Request cancelled" : "No response"}</strong>
            {!cancelled && <span className="reason">{error}</span>}
            <div className="actions">
              <button className="btn" onClick={onSend}>
                {cancelled ? "Send again" : "Try again"}
              </button>
              {!cancelled && (
                <button className="btn" onClick={onEnvironment}>
                  Switch environment
                </button>
              )}
            </div>
          </div>
        ) : (
          nothingYet
        )
      ) : tab === "Headers" ? (
        <div className="scroll" tabIndex={-1}>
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
        <Body text={response.body} headers={response.headers} />
      ) : (
        <p className="empty">The response has no body.</p>
      )}
    </section>
  )
}

// Without a response, these tabs explain why instead of showing their content.
const NEEDS_RESPONSE: ResponseTab[] = ["Body", "Headers", "Cookies"]

function Status({ code, text = "" }: { code: number; text?: string }) {
  return (
    <strong className={statusClass(code)}>
      {code} {text}
    </strong>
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

function Cookies({
  response,
}: {
  response: NonNullable<SendResult["response"]>
}) {
  const { sentCookies = [], cookies = [] } = response
  if (!sentCookies.length && !cookies.length)
    return <p className="empty">No cookies were sent or received.</p>
  return (
    <div className="scroll" tabIndex={-1}>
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

interface ResultItem {
  /** Without a value, it was cancelled or never ran. */
  passed?: boolean
  name: string
  detail?: string
}

function resultItems(execution: SendResult["execution"] = {}): ResultItem[] {
  const { scripts, captures, assertions, tests } = execution
  const notRun = (group: { evaluated: boolean } | undefined, name: string) =>
    group?.evaluated === false ? [{ name }] : []
  return [
    ...notRun(scripts, "Scripts"),
    ...(scripts?.results ?? []).map((script) => {
      const unsaved = script.persistence?.find(
        ({ status }) => status === "failed",
      )
      return {
        passed: script.cancelled ? undefined : script.success && !unsaved,
        name: `${script.phase === "pre" ? "Pre" : "Post"} script (${script.scope})`,
        detail: script.cancelled
          ? "Cancelled"
          : (script.error ?? unsaved?.error)?.message,
      }
    }),
    ...notRun(captures, "Captures"),
    ...(captures?.results ?? []).map((capture) => ({
      passed: capture.success,
      name: `Capture ${capture.variable} from ${capture.expression}`,
      detail: capture.success ? undefined : capture.message,
    })),
    ...notRun(assertions, "Assertions"),
    ...(assertions?.results ?? []).map((assertion) => ({
      passed: assertion.passed,
      name: `${assertion.expression} ${assertion.operator} ${assertion.expected === undefined ? "" : JSON.stringify(assertion.expected)}`,
      detail: assertion.passed ? undefined : assertion.message,
    })),
    ...notRun(tests, "Tests"),
    ...(tests?.results ?? []).map((test) => ({
      passed: test.passed,
      name: test.name,
      detail: test.passed ? undefined : test.message,
    })),
    // Only inherited scripts fill the list.
    ...(tests?.errors ?? [tests?.error ?? []].flat()).map((error) => ({
      passed: false,
      name: "Test script",
      detail: error.message,
    })),
    ...(tests?.cancelled ? [{ name: "Tests", detail: "Cancelled" }] : []),
  ]
}

function Results({ items }: { items: ResultItem[] }) {
  if (!items.length)
    return (
      <p className="empty">
        Checks and scripts of this request show their results here.
      </p>
    )
  return (
    <ul className="scroll results" tabIndex={-1}>
      {items.map(({ passed, name, detail }, index) => (
        <li key={index}>
          <strong className={passed ? "s2" : passed === false ? "s4" : "off"}>
            {passed ? "Passed" : passed === false ? "Failed" : "Not run"}
          </strong>
          <span>{name}</span>
          {detail && <small>{detail}</small>}
        </li>
      ))}
    </ul>
  )
}

function Network({ result, empty }: { result?: SendResult; empty: ReactNode }) {
  if (!result?.network?.length) return empty
  const { response, network } = result
  const phases = response
    ? timingWaterfall(response, TRACK).filter(({ ms }) => ms !== undefined)
    : []
  return (
    <div className="scroll network" tabIndex={-1}>
      {response && (
        <HeaderTable
          title="Summary"
          titleHidden
          headers={responseMetricRows(response).map(({ label, value }) => ({
            key: label,
            value,
          }))}
        />
      )}
      {phases.length > 0 && (
        <div className="waterfall">
          {phases.map(({ label, ms, offset, width }) => (
            <div key={label}>
              <span>{label}</span>
              <span className="mono">{formatPhase(ms)}</span>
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
      <table className="events" aria-label="Events">
        <tbody>
          {network.map((event, index) => (
            <tr key={index} className={networkEventColor(event)}>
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
      <Body text={text} headers={headers} label={label} />
    </>
  )
}
