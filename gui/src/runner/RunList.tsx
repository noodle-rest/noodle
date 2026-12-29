import { Fragment, memo } from "react"
import type { AppState } from "../app/useAppState"
import { BusyIcon } from "../components/CancelIcon"
import { Choice } from "../components/controls"
import { Message } from "../components/Message"
import { shortMethod } from "../components/Palette"
import { statusClass } from "../response/Status"
import { elapsed } from "../response/units"
import { FolderName, ownTags, Tags } from "./GroupHead"
import {
  endText,
  goneItem,
  groupsOf,
  progressText,
  type Run,
  type RunItem,
  type RunRow,
} from "./runner"

/** What a row says instead of a status. */
const words = ({ result }: Run) => ({
  cancelled: "Stopped",
  skipped: result?.cancelled ? "Not run" : "Skipped",
  failed: "Error",
})

const isDone = ({ state }: RunRow) => state === "passed" || state === "failed"

/** The requests of a run in their order, each with its result as soon as it has one. */
export function RunList({ app }: { app: AppState }) {
  const { environmentColor, runner } = app
  const { run, running, open, openRow, onlyFailed, showOnly } = runner
  if (!run)
    return <p className="empty">Run the requests to see their results.</p>
  const { rows, result, environment } = run
  const items = new Map(runner.items.map((item) => [item.id, item]))
  const itemOf = ({ id }: RunRow) => items.get(id) ?? goneItem(id)
  const matching = rows.filter((row) => runner.matches(itemOf(row)))
  const failed = matching.filter(({ state }) => state === "failed")
  const shown = onlyFailed ? failed : matching
  const last = rows.at(-1)?.iteration
  /** One for each row of the data file. */
  const parts =
    last === undefined
      ? [shown]
      : Array.from({ length: last + 1 }, (_, at) =>
          shown.filter(({ iteration }) => iteration === at),
        )
  const wordOf = words(run)
  return (
    <>
      <div className="run-line" tabIndex={-1}>
        <span id="run-results-label" hidden>
          Results
        </span>
        <Choice
          id="run-results"
          options={[
            { id: "all", label: `All ${matching.length}` },
            {
              id: "failed",
              label: (
                <>
                  Failed{" "}
                  <span className={failed.length ? "s5" : undefined}>
                    {failed.length}
                  </span>
                </>
              ),
            },
          ]}
          value={onlyFailed ? "failed" : "all"}
          onChange={(which) => showOnly(which === "failed")}
        />
        <span className="end">
          <span className="env">
            <span
              className="dot"
              style={{ background: environmentColor(environment) }}
            />
            <span className="name">{environment ?? "No environment"}</span>
          </span>
          <span role="status">
            {run.stopping && running
              ? "Stopping…"
              : running
                ? progressText(run)
                : endText(run)}
          </span>
        </span>
      </div>
      {result?.warnings?.map((text) => (
        <Message key={text} warning title={text} />
      ))}
      {/* shortcut: every row is on the page, up to the limit of 10,000; use useRowsInView when that is slow. */}
      <div className="ran">
        {parts.map(
          (rows, at) =>
            rows.length > 0 && (
              <Fragment key={at}>
                {last !== undefined && (
                  <h3>
                    Row {at + 1} of {last + 1}
                  </h3>
                )}
                {groupsOf(rows, itemOf).map(({ item, rows }) => (
                  <div
                    key={rows[0]!.key}
                    role="group"
                    aria-label={item.folders.join(" / ")}
                  >
                    <div className="folder-name">
                      <FolderName item={item} />
                    </div>
                    {rows.map((row) => (
                      <Row
                        key={row.key}
                        row={row}
                        item={itemOf(row)}
                        isOpen={open ? row.key === open : undefined}
                        word={
                          isDone(row) && row.status !== undefined
                            ? undefined
                            : wordOf[row.state as keyof typeof wordOf]
                        }
                        onOpen={openRow}
                      />
                    ))}
                  </div>
                ))}
              </Fragment>
            ),
        )}
      </div>
      {!shown.length && (
        <p className="empty">
          {!rows.length
            ? "Starting…"
            : onlyFailed && matching.length
              ? "Nothing failed."
              : "No request matches."}
        </p>
      )}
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
    item,
    isOpen,
    word,
    onOpen,
  }: {
    row: RunRow
    item: RunItem
    /** Undefined while no row is, because the arrows then only move the focus. */
    isOpen?: boolean
    word?: string
    onOpen: (key?: string) => void
  }) {
    const { name, method } = item
    const done = state === "passed" || state === "failed"
    return (
      <button
        className={done || state === "sending" ? undefined : "next"}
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
        <span className="name">{name}</span>
        <span className="end">
          {stage && stage !== "main" && <span className="note">{stage}</span>}
          <Tags tags={ownTags(item)} />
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
    before.item === after.item &&
    before.isOpen === after.isOpen &&
    before.word === after.word,
)
