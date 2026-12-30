import { useEffect, useRef, useState } from "react"
import type { DiffRow } from "./diffRows"

// shortcut: this many lines are on the page at first, and as many more each time its
// end is in view; draw only those in view when people compare much longer texts.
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
  const [drawn, setDrawn] = useState(LIMIT)
  const selected = rows.findIndex(
    (row) => at !== undefined && row.kind !== "skipped" && row.change === at,
  )
  const limit = Math.max(drawn, selected + LIMIT)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!end.current) return
    const observer = new IntersectionObserver(
      ([entry]) => entry!.isIntersecting && setDrawn(limit + LIMIT),
    )
    observer.observe(end.current)
    return () => observer.disconnect()
  }, [limit, rows])
  let change = -1
  return (
    <div className="diff">
      {rows.slice(0, limit).map((row, index) => {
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
      {rows.length > limit && (
        <div className="same" ref={end}>
          {count(rows.length - limit)} more
        </div>
      )}
    </div>
  )
}
