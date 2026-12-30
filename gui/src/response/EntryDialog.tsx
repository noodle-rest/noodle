import { useContext, useState } from "react"
import type { TimelineEntry } from "../../../src/schema"
import { formatTransferSize } from "../../../src/ui/format"
import { formatRequestUrl } from "../../../src/ui/timeline/formatTimeline"
import { Dialog } from "../components/Dialog"
import { shortMethod } from "../components/Palette"
import type { ResponseActions } from "./BodyActions"
import { ENTRY_TABS, EntryView, type EntryTab } from "./EntryView"
import { EntryStatus } from "./Status"
import { spaced } from "./units"
import { NoticeContext } from "./valueActions"

/** One request of the history, with what came back. */
export function EntryDialog({
  dir,
  id,
  entry,
  environmentColor,
  withKey,
  onNewer,
  onOlder,
  onExport,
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
  /** Saves all of it to a file. */
  onExport: () => void
  onClose: () => void
}) {
  const { request, response, error, envName } = entry
  const [tab, setTab] = useState<EntryTab>("Response")
  const notice = useContext(NoticeContext)
  const turn = (step: number) => () =>
    setTab(
      ENTRY_TABS[
        (ENTRY_TABS.indexOf(tab) + step + ENTRY_TABS.length) % ENTRY_TABS.length
      ]!,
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
        // As in the terminal app.
        e: onExport,
      }}
      note={
        <>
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
          <button type="button" className="btn" onClick={onExport}>
            <kbd>E</kbd>Export
          </button>
        </>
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
      <EntryView
        dir={dir}
        id={id}
        entry={entry}
        tab={tab}
        onTab={setTab}
        withKey={withKey}
        cutOff="This body was cut off when it was saved"
        takesFocus
      />
      {notice}
    </Dialog>
  )
}
