import { memo } from "react"
import type { AppState } from "../app/useAppState"
import { BusyIcon } from "../components/CancelIcon"
import { Message } from "../components/Message"
import { shortMethod } from "../components/Palette"
import { allRequests } from "../requests/tree"
import { statusClass } from "../response/Status"
import { elapsed } from "../response/units"
import { checkCounts, type Run, type RunRow } from "./runner"

/** What a row says instead of a status. */
const words = ({ result }: Run) => ({
  cancelled: "Stopped",
  skipped: result?.cancelled ? "Not run" : "Skipped",
  failed: "Error",
})

const isDone = ({ state }: RunRow) => state === "passed" || state === "failed"

/** The requests of a run in their order, each with its result as soon as it has one. */
export function RunList({ app }: { app: AppState }) {
  const { collection, environmentColor } = app
  const { run, running, open, openRow } = app.runner
  const { rows, result, environment } = run!
  const last = rows.at(-1)?.iteration
  /** How many rows the data file has. */
  const iterations = last === undefined ? undefined : last + 1
  // Renamed or deleted since, a request still has its ID.
  const items = new Map(
    allRequests(collection!.tree).map((item) => [item.id, item]),
  )
  const slowest = Math.max(...rows.map(({ timeMs = 0 }) => timeMs), 1)
  const wordOf = words(run!)
  const groups =
    iterations === undefined
      ? [rows]
      : Array.from({ length: iterations }, (_, at) =>
          rows.filter(({ iteration }) => iteration === at),
        )
  return (
    <>
      {result?.warnings?.map((text) => (
        <Message key={text} warning title={text} />
      ))}
      {result && !open && (
        <table className="sums" aria-label="Summary">
          <tbody>
            {checkCounts(run!).map(({ title, failed, passed }) => (
              <tr key={title}>
                <th scope="row">{title}</th>
                <td>
                  {failed > 0 && <span className="s5">{failed} failed</span>}
                  {failed > 0 && passed > 0 && ", "}
                  {passed > 0 && `${passed} passed`}
                </td>
              </tr>
            ))}
            <tr>
              <th scope="row">Environment</th>
              <td>
                <span className="env">
                  <span
                    className="dot"
                    style={{ background: environmentColor(environment) }}
                  />
                  {environment ?? "None"}
                </span>
              </td>
            </tr>
          </tbody>
        </table>
      )}
      {/* shortcut: every row is on the page, up to the limit of 10,000; use useRowsInView when that is slow. */}
      <div
        className={open ? "ran narrow" : "ran"}
        style={{ "--slowest": slowest } as React.CSSProperties}
      >
        {groups.map((rows, at) => {
          const failed = rows.filter(({ state }) => state === "failed").length
          return [
            iterations !== undefined && (
              <h3 key={`row ${at}`}>
                Row {at + 1} of {iterations}
                {failed > 0 && (
                  <small>
                    <span className="s5" title={`${failed} failed`}>
                      {failed}
                    </span>
                  </small>
                )}
              </h3>
            ),
            ...rows.map((row) => (
              <Row
                key={row.key}
                row={row}
                name={items.get(row.id)?.name ?? row.id}
                method={items.get(row.id)?.method ?? ""}
                isOpen={open ? row.key === open : undefined}
                word={
                  isDone(row) && row.status !== undefined
                    ? undefined
                    : wordOf[row.state as keyof typeof wordOf]
                }
                onOpen={openRow}
              />
            )),
          ]
        })}
      </div>
      {running && !rows.length && <p className="empty">Starting…</p>}
    </>
  )
}

const MARKS = {
  waiting: ["next", "Waiting"],
  passed: ["s2", "Passed"],
  failed: ["s5", "Failed"],
  cancelled: ["next", "Stopped"],
  skipped: ["next", "Not run"],
} as const

/** Only a row that changed is drawn again. */
const Row = memo(
  function Row({
    row: { key, stage, state, status, timeMs },
    name,
    method,
    isOpen,
    word,
    onOpen,
  }: {
    row: RunRow
    name: string
    method: string
    /** Undefined while no row is, because the arrows then only move the focus. */
    isOpen?: boolean
    word?: string
    onOpen: (key?: string) => void
  }) {
    const done = state === "passed" || state === "failed"
    return (
      <button
        className={`${done || state === "sending" ? "" : "next"} ${state === "failed" ? "failed" : ""}`}
        aria-current={isOpen}
        // Only these have details.
        disabled={!done && state !== "cancelled"}
        onClick={({ currentTarget }) => {
          currentTarget.focus() // Safari's engine does not focus a clicked button.
          onOpen(isOpen ? undefined : key)
        }}
      >
        {state === "sending" ? (
          <BusyIcon size={12} label="Running" />
        ) : (
          <span
            className={`dot ${MARKS[state][0]}`}
            role="img"
            aria-label={MARKS[state][1]}
          />
        )}
        <span className={`method ${method}`}>{shortMethod(method)}</span>
        <span className="name">
          {name}
          {stage && stage !== "main" && <span className="note">{stage}</span>}
        </span>
        <span className="bar">
          {done && <i style={{ "--time": timeMs } as React.CSSProperties} />}
        </span>
        {word ? (
          <span className={`word ${state === "failed" ? "s5" : ""}`}>
            {word}
          </span>
        ) : (
          <>
            <code className={statusClass(status ?? null)}>{status}</code>
            <code className="ms">{done && elapsed(timeMs!)}</code>
          </>
        )}
      </button>
    )
  },
  (before, after) =>
    before.row === after.row &&
    before.name === after.name &&
    before.method === after.method &&
    before.isOpen === after.isOpen &&
    before.word === after.word,
)
