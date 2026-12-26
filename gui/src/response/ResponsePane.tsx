import { Check, Minus, Send, TriangleAlert, X } from "lucide-react"
import { formatSize, formatTransferSize } from "../../../src/ui/format"
import type { SendResult } from "../backend/noodle"
import { Tabs } from "../components/Tabs"
import { keyLabel } from "../keyboard/keys"
import { Cookies } from "./Cookies"
import { HeaderTable, pairs } from "./HeaderTable"
import { Network } from "./Network"
import { ResponseBody } from "./ResponseBody"
import { resultItems, Results } from "./Results"
import { Status } from "./Status"
import { Timeline } from "./Timeline"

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

export function ResponsePane({
  hidden,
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
  /** The other pane fills the space of both. */
  hidden: boolean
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
      inert={hidden}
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
                <span className="s5">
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
              <span>Receiving {spaced(formatSize(sending.bytes ?? 0))}</span>
            </>
          ) : response ? (
            <>
              <Status code={response.status} text={response.statusText} />
              <span>
                {spaced(formatTransferSize(response.size, response.transfer))}{" "}
                <span>in</span> {Math.round(response.timeMs)} ms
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
        <div className="scroll names" tabIndex={-1}>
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
        <ResponseBody text={response.body} headers={response.headers} />
      ) : (
        <p className="empty">The response has no body.</p>
      )}
    </section>
  )
}

/** "31B" as "31 B": without the space, the B looks like an 8. */
const spaced = (size: string) =>
  size.replace(/(\d)([KM]?B)/g, "$1 $2").replace("→", " → ")

// Without a response, these tabs explain why instead of showing their content.
const NEEDS_RESPONSE: ResponseTab[] = ["Body", "Headers", "Cookies"]

function Waiting() {
  return (
    <div className="empty">
      <span className="spinner" />
      Waiting for the response
    </div>
  )
}
