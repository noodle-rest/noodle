import { useContext, useEffect, useMemo, useRef, useState } from "react"
import { flushSync } from "react-dom"
import type { TimelineEntry } from "../../../src/schema"
import { formatTransferSize } from "../../../src/ui/format"
import { Dialog } from "../components/Dialog"
import { Diff } from "../components/Diff"
import { diffRows } from "../components/diffRows"
import { ErrorMessage, Message } from "../components/Message"
import { Tabs } from "../components/Tabs"
import { useSavedText } from "./EntryView"
import { formatBody } from "./formatBody"
import { EntryStatus, Status } from "./Status"
import { Ago } from "./Timeline"
import { spaced } from "./units"
import { NoticeContext } from "./valueActions"

const TABS = ["Body", "Headers"] as const

const headerText = ({ response }: TimelineEntry) =>
  Object.entries(response?.headers ?? {})
    .map(([name, value]) => `${name}: ${value}`)
    .sort()
    .join("\n")

/** Why the body in the history is not the one that came. */
const missingOf = ({ response }: TimelineEntry) =>
  !response
    ? "had no response"
    : response.bodyKind === "binary"
      ? "had a binary body, which was not kept"
      : response.bodyTruncated
        ? "was cut off when it was saved"
        : undefined

/** What is different between two responses of the history. */
export function CompareDialog({
  dir,
  id,
  older,
  newer,
  onClose,
}: {
  dir: string
  id: string
  older: TimelineEntry
  newer: TimelineEntry
  onClose: () => void
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Body")
  const [at, setAt] = useState<number>()
  const notice = useContext(NoticeContext)
  const box = useRef<HTMLDivElement>(null)
  const saved = [
    useSavedText(dir, id, older.response),
    useSavedText(dir, id, newer.response),
  ]
  const [before, after] = [older, newer].map(({ response }, side) => {
    const { text = "" } = saved[side]!
    return formatBody(text, response?.headers ?? {}) ?? text
  }) as [string, string]
  const loading = saved.some((it) => it.loading)
  const error = saved.find((it) => it.error)?.error
  const diffs = {
    Body: useMemo(() => diffRows(before, after), [before, after]),
    Headers: useMemo(
      () => diffRows(headerText(older), headerText(newer)),
      [older, newer],
    ),
  }
  const { rows, changes } = diffs[tab]
  const places = () =>
    box.current!.querySelectorAll<HTMLElement>("[data-change]")
  const go = (step: number) => {
    const next = at === undefined ? (step > 0 ? 0 : changes - 1) : at + step
    if (next < 0 || next >= changes) return
    // A change far below is not on the page before.
    flushSync(() => setAt(next))
    places()[next]?.scrollIntoView({ block: "center" })
  }
  const show = (next: (typeof TABS)[number]) => {
    setTab(next)
    setAt(undefined)
    box.current!.scrollTo(0, 0)
  }
  const other = () => show(tab === "Body" ? "Headers" : "Body")
  useEffect(() => box.current!.focus(), [])
  const notes = [[older, "older"] as const, [newer, "newer"] as const].flatMap(
    ([entry, name]) => {
      const missing = tab === "Body" && missingOf(entry)
      return missing ? [`The ${name} one ${missing}`] : []
    },
  )

  return (
    <Dialog
      title="Compare responses"
      className="entry compare"
      onClose={onClose}
      keys={{
        arrowup: () => go(-1),
        arrowdown: () => go(1),
        arrowleft: other,
        arrowright: other,
      }}
      note={
        <div>
          <button
            type="button"
            className="btn"
            disabled={!changes || at === 0}
            onClick={() => go(-1)}
          >
            <kbd>↑</kbd>Previous change
          </button>
          <button
            type="button"
            className="btn"
            disabled={!changes || at === changes - 1}
            onClick={() => go(1)}
          >
            <kbd>↓</kbd>Next change
          </button>
        </div>
      }
    >
      <div className="sides">
        {[older, newer].map((entry, side) => (
          <div key={side}>
            {entry.response ? (
              <Status
                code={entry.response.status}
                text={entry.response.statusText}
              />
            ) : (
              <EntryStatus entry={entry} />
            )}
            <Ago timestamp={entry.timestamp} />
            {entry.response && (
              <span>
                {spaced(
                  formatTransferSize(
                    entry.response.size,
                    entry.response.transfer,
                  ),
                )}{" "}
                in {Math.round(entry.response.timeMs)} ms
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="head">
        <Tabs
          tabs={TABS}
          value={tab}
          onChange={show}
          badges={{
            Body: loading ? undefined : diffs.Body.changes,
            Headers: diffs.Headers.changes,
          }}
        />
      </div>
      {notes.map((note) => (
        <Message key={note} warning title={note} />
      ))}
      <div className="box scroll" ref={box} tabIndex={0}>
        {tab === "Body" && error ? (
          <ErrorMessage text={error} />
        ) : tab === "Body" && loading ? null : changes ? (
          <Diff rows={rows} at={at} />
        ) : (
          <p className="empty">
            {tab === "Body"
              ? "Both bodies are the same."
              : "Both have the same headers."}
          </p>
        )}
      </div>
      {notice}
    </Dialog>
  )
}
