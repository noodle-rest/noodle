import type { DiffRow } from "./diffRows"

// shortcut: at most this many lines are on the page; draw only those in view when
// people compare longer texts.
const LIMIT = 3000

const SIGNS = { same: " ", minus: "-", plus: "+" }
const count = (lines: number) =>
  `${lines.toLocaleString("en-US")} ${lines === 1 ? "line" : "lines"}`

/** The lines of two versions of a text, with what is different between them. */
export function Diff({
  rows,
  at,
}: {
  rows: DiffRow[]
  /** The change that is selected. */
  at?: number
}) {
  let change = -1
  return (
    <div className="diff">
      {rows.slice(0, LIMIT).map((row, index) => {
        if (row.kind === "skipped")
          return (
            <div key={index} className="same">
              {count(row.count)} without changes
            </div>
          )
        if (row.change !== undefined) change = row.change
        return (
          <div
            key={index}
            className={row.kind === "same" ? undefined : row.kind}
            data-change={row.change}
            aria-current={(row.kind !== "same" && change === at) || undefined}
          >
            <i>{row.before}</i>
            <i>{row.after}</i>
            <b>{SIGNS[row.kind]}</b>
            <span>
              {row.parts.map(({ text, changed }, part) =>
                changed ? <mark key={part}>{text}</mark> : text,
              )}
            </span>
          </div>
        )
      })}
      {rows.length > LIMIT && (
        <div className="same">
          {count(rows.length - LIMIT)} more, which are not shown
        </div>
      )}
    </div>
  )
}
