import { ChevronDown, ListChecks, Play } from "lucide-react"
import { useId, useState, type ReactNode } from "react"
import type { AppState } from "../app/useAppState"
import { CancelIcon } from "../components/CancelIcon"
import { NumberField, TagsField } from "../components/controls"
import { Popup } from "../components/Popup"
import { PathInput } from "../editor/PathInput"
import { outcome, progressText, selectionText, tagsText } from "./runner"

/** The options of a run, how it goes, and the button that starts and stops it. */
export function RunnerBar({ app }: { app: AppState }) {
  const { runner, collection, runBlockers, keyFor, withKey } = app
  const { options, change, data, run, running, showsRun } = runner
  const { includeTags, excludeTags, dataPath, delayMs, failFast } = options
  const tags = useId()
  const isLate = !!run?.stopping
  return (
    <div className="url options" data-pane="url" tabIndex={-1}>
      <div className="parts">
        <Option
          label="Tags"
          text={tagsText(options)}
          isSet={includeTags.length + excludeTags.length > 0}
          width={380}
          locked={running}
        >
          <div className="line-of">
            <label htmlFor={`${tags}-with`}>Only with</label>
            <TagsField
              id={`${tags}-with`}
              tags={includeTags}
              onChange={(includeTags) => change({ includeTags })}
            />
          </div>
          <p>A request needs all of them.</p>
          <div className="line-of">
            <label htmlFor={`${tags}-without`}>Not with</label>
            <TagsField
              id={`${tags}-without`}
              tags={excludeTags}
              onChange={(excludeTags) => change({ excludeTags })}
            />
          </div>
          <p>One of them leaves a request out.</p>
        </Option>
        <Option
          label="Data file"
          text={dataPath.split(/[/\\]/).at(-1) || "No data file"}
          isSet={!!dataPath}
          width={400}
          locked={running}
        >
          <div className="line-of">
            <span>Data file</span>
            <div className="field">
              <PathInput
                label="Data file"
                setting="file"
                placeholder="./users.csv"
                value={dataPath}
                aria-invalid={!!data?.error}
                onChange={(dataPath) => change({ dataPath })}
              />
            </div>
          </div>
          <p className={data?.error ? "bad" : undefined} role="status">
            {data?.error ??
              (data?.rows
                ? `${data.rows} ${data.rows === 1 ? "row" : "rows"}. Everything runs once for each row.`
                : "Everything runs once for each row of a CSV or JSON file.")}
          </p>
        </Option>
        <Option
          label="Delay"
          text={delayMs ? `${delayMs} ms` : "No delay"}
          isSet={delayMs > 0}
          width={270}
          locked={running}
        >
          <div className="line-of">
            <span id={`${tags}-delay-label`}>Delay</span>
            <NumberField
              id={`${tags}-delay`}
              unit="ms"
              min={0}
              value={delayMs}
              onChange={(delayMs) => change({ delayMs })}
            />
          </div>
          <p>Between one request and the next.</p>
        </Option>
        <label className="stop">
          <input
            type="checkbox"
            className="check"
            checked={failFast}
            disabled={running}
            onChange={({ target }) => change({ failFast: target.checked })}
          />
          Stop on failure
        </label>
      </div>
      <span className="count" role="status">
        {running
          ? isLate
            ? "Stopping…"
            : progressText(run!)
          : showsRun
            ? outcome(run!).map(({ text, bad }, at) => (
                <span key={text}>
                  {at > 0 && ", "}
                  <span className={bad ? "s5" : undefined}>{text}</span>
                </span>
              ))
            : collection &&
              selectionText(runner.ids.length, collection, data?.rows)}
      </span>
      {showsRun && !running && (
        <button
          className="icon-button"
          aria-label="Change the selection"
          title="Change the selection  Esc"
          onClick={app.chooseRun}
        >
          <ListChecks />
        </button>
      )}
      <button
        className="outline keyed send"
        aria-label={running ? "Stop" : "Run"}
        title={withKey(running ? "Stop" : "Run", "request_send")}
        disabled={running ? isLate : !runner.isReady || runBlockers.length > 0}
        onClick={app.startOrStopRun}
      >
        {running ? <CancelIcon /> : <Play size={14} />}
        <kbd>{keyFor("request_send")}</kbd>
      </button>
    </div>
  )
}

/** A button that shows an option, and opens its fields. */
function Option({
  label,
  text,
  isSet,
  width,
  locked,
  children,
}: {
  label: string
  text: string
  isSet: boolean
  width: number
  locked: boolean
  children: ReactNode
}) {
  const [at, setAt] = useState<DOMRect>()
  return (
    <>
      <button
        className={`field pick quiet ${isSet ? "set" : ""}`}
        aria-label={`${label}: ${text}`}
        aria-haspopup="dialog"
        aria-expanded={!!at}
        disabled={locked}
        onClick={({ currentTarget }) => {
          currentTarget.focus() // Safari's engine does not focus a clicked button.
          setAt(currentTarget.getBoundingClientRect())
        }}
      >
        <span className="name">{text}</span>
        <ChevronDown size={14} />
      </button>
      {at && (
        <Popup
          label={label}
          at={at}
          width={width}
          onClose={() => setAt(undefined)}
        >
          {children}
        </Popup>
      )}
    </>
  )
}
