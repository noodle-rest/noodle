import type { ReactNode } from "react"
import type { NetworkEvent, Response } from "../../../src/schema"
import {
  formatCompression,
  formatPhase,
  formatSize,
  networkEventColor,
  timingWaterfall,
} from "../../../src/ui/format"
import { HeaderTable, tableText } from "./HeaderTable"
import { statusClass } from "./Status"
import { spaced } from "./units"

const time = (ms: number | undefined) => spaced(formatPhase(ms))

/** What the bar and the line with the status do not say. */
function factsOf({
  timings,
  transfer,
}: Pick<Response, "timings" | "transfer">): { key: string; value: string }[] {
  const facts = []
  if (timings) facts.push({ key: "First byte", value: time(timings.ttfbMs) })
  if (timings?.legs) {
    const { legs } = timings
    // Authentication can need more than one request too.
    const isRedirect = legs
      .slice(0, -1)
      .every(({ status }) => status >= 300 && status < 400)
    facts.push({
      key: isRedirect ? "Redirects" : "Requests",
      value: legs
        .map(({ status, ttfbMs }) => `${status} in ${time(ttfbMs)}`)
        .join(" → "),
    })
  }
  if (transfer) {
    const { wireBytes, decodedBytes, encoding, undecoded } = transfer
    const compression = formatCompression(transfer)
    const kind = compression
      ? `${spaced(formatSize(decodedBytes))} decoded, ${compression}`
      : undecoded
        ? `unknown encoding "${encoding}", not decoded`
        : "not compressed"
    facts.push({
      key: "Size",
      value: `${spaced(formatSize(wireBytes))}, ${kind}`,
    })
  }
  return facts
}

/** Only what needs attention has a color, and the result. */
function eventClass(event: NetworkEvent, status?: number) {
  if (event.type === "request") return "request"
  if (event.type === "redirect") return
  if (status !== undefined) return statusClass(status)
  const color = networkEventColor(event)
  return color === "error" || color === "warning" ? color : undefined
}

/** What was just sent, or an entry of the history. */
interface Exchange {
  network?: NetworkEvent[]
  response?: Pick<Response, "status" | "timeMs" | "timings" | "transfer">
}

const stepsOf = ({ response }: Exchange) =>
  (response ? timingWaterfall(response, 0) : []).flatMap(({ label, ms }) =>
    ms === undefined
      ? []
      : [{ label: label === "Wait" ? "Waiting" : label, ms }],
  )

/** The line with the status says when it was complete. */
const eventsOf = ({ network = [] }: Exchange) =>
  network.filter(
    ({ type, message }) => type !== "complete" && message !== "Proxy: direct",
  )

export const networkText = (exchange: Exchange) =>
  tableText([
    {
      title: "Timing",
      headers: stepsOf(exchange).map(({ label, ms }) => ({
        key: label,
        value: time(ms),
      })),
    },
    {
      title: "Summary",
      headers: exchange.response ? factsOf(exchange.response) : [],
    },
    {
      title: "Events",
      headers: eventsOf(exchange).map(({ timeMs, message }) => ({
        key: `${Math.round(timeMs)} ms`,
        value: message,
      })),
    },
  ])

export function Network({
  result,
  empty,
}: {
  result?: Exchange
  empty: ReactNode
}) {
  if (!result?.network?.length) return empty
  const { response } = result
  const steps = stepsOf(result)
  // Shares, because less than 1 in all would not fill the bar.
  const total = steps.reduce((sum, { ms }) => sum + ms, 0) || 1
  const events = eventsOf(result)
  const answer = events.findLast(({ type }) => type === "response")
  return (
    <div className="scroll network" tabIndex={-1}>
      {steps.length > 0 && (
        <section className="timing" aria-label="Timing">
          <h3>
            Timing<small>{steps.length}</small>
          </h3>
          <div className="bar" aria-hidden>
            {steps.map((step) => (
              <i
                key={step.label}
                data-step={step.label}
                title={`${step.label} ${time(step.ms)}`}
                style={{ flexGrow: step.ms / total }}
              />
            ))}
          </div>
          <ul>
            {steps.map((step) => (
              <li key={step.label} data-step={step.label}>
                {step.label} <span className="mono">{time(step.ms)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {response && (
        <HeaderTable title="Summary" titleHidden headers={factsOf(response)} />
      )}
      <table className="events" aria-label="Events">
        <caption>
          Events<small>{events.length}</small>
        </caption>
        {/* A group for each request that a redirect leads to. */}
        {events
          .reduce<NetworkEvent[][]>(
            (groups, event, index) => {
              if (events[index - 1]?.type === "redirect") groups.push([])
              groups.at(-1)!.push(event)
              return groups
            },
            [[]],
          )
          .map((group, index) => (
            <tbody key={index}>
              {group.map((event, index) => (
                <tr
                  key={index}
                  className={eventClass(
                    event,
                    event === answer ? response?.status : undefined,
                  )}
                >
                  <th scope="row">{Math.round(event.timeMs)} ms</th>
                  <td>{event.message}</td>
                </tr>
              ))}
            </tbody>
          ))}
      </table>
    </div>
  )
}
