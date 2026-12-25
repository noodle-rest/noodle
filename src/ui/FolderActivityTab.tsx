import type { BoxRenderable } from "@opentui/core"
import { stringWidth } from "bun"
import { useRef, useState } from "react"
import { truncateToWidth } from "./format"
import { methodColor } from "./formatRequest"
import type { Theme } from "./theme"
import type {
  FolderActivityStats,
  RequestActivityStats,
} from "./useFolderActivity"

const UNREADABLE = "unreadable"
const MIN_NAME_WIDTH = 10

type Column = "method" | "ok" | "avg" | "calls" | "last"
const HEADERS: Record<Column, string> = {
  method: "Method",
  ok: "OK%",
  avg: "Avg",
  calls: "",
  last: "Last",
}
const COLUMNS = Object.keys(HEADERS) as Column[]
// Least important first.
const DROP_ORDER: Column[] = ["calls", "avg", "last", "ok", "method"]

function shortMethod(m: string): string {
  return m === "DELETE" ? "DEL" : m
}

function pct(v: number): string {
  return `${Math.round(v * 100)}%`
}

function ms(v: number): string {
  if (v < 1000) return `${v}ms`
  return `${(v / 1000).toFixed(1)}s`
}

function relativeTime(ts: number): string {
  const diff = Date.now() - ts
  const sec = Math.floor(diff / 1000)
  if (sec < 5) return "now"
  if (sec < 60) return `${sec}s`
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}m`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h`
  return `${Math.floor(hr / 24)}d`
}

function cellsFor(
  r: RequestActivityStats,
  maxEntries: number,
): Record<Column, string> {
  // Older entries are evicted at the limit, so the real count is unknown there.
  const calls =
    r.callCount >= maxEntries ? `${r.callCount}+` : `${r.callCount}c`
  return {
    method: shortMethod(r.method),
    ok: r.successRate !== null ? pct(r.successRate) : "\u2014",
    avg: r.avgTimeMs !== null ? ms(r.avgTimeMs) : "\u2014",
    calls: r.callCount > 0 ? `${calls} \u00B7` : "",
    last: r.lastSent !== null ? relativeTime(r.lastSent) : "\u2014",
  }
}

function fit(text: string, width: number): string {
  const fitted = truncateToWidth(text, width)
  return fitted + " ".repeat(Math.max(0, width - stringWidth(fitted)))
}

export function FolderActivityTab({
  stats,
  maxEntries,
  theme,
}: {
  stats: FolderActivityStats | null
  maxEntries: number
  theme: Theme
}) {
  const ref = useRef<BoxRenderable | null>(null)
  const [width, setWidth] = useState(0)
  return (
    <box
      ref={ref}
      onSizeChange={() => setWidth(ref.current?.width ?? 0)}
      style={{ flexDirection: "column", width: "100%" }}
    >
      {!stats ? (
        <text fg={theme.textMuted}>Loading...</text>
      ) : stats.requests.length === 0 ? (
        <text fg={theme.textMuted}>No requests in this folder.</text>
      ) : stats.requests.every((r) => r.callCount === 0 && !r.unreadable) ? (
        <text fg={theme.textMuted}>
          No activity yet. Send requests to see stats.
        </text>
      ) : width > 2 ? (
        <ActivityTable
          requests={stats.requests}
          maxEntries={maxEntries}
          width={width - 2}
          theme={theme}
        />
      ) : null}
    </box>
  )
}

function ActivityTable({
  requests,
  maxEntries,
  width,
  theme,
}: {
  requests: RequestActivityStats[]
  maxEntries: number
  width: number
  theme: Theme
}) {
  const rows = requests.map((r) => ({ r, cells: cellsFor(r, maxEntries) }))
  const widths = Object.fromEntries(
    COLUMNS.map((column) => [
      column,
      Math.max(
        HEADERS[column].length,
        ...rows.map(({ cells }) => cells[column].length),
      ),
    ]),
  ) as Record<Column, number>
  const minNameWidth = Math.min(
    MIN_NAME_WIDTH,
    Math.max(...requests.map((r) => stringWidth(r.name))),
  )

  // Every column takes one more cell for the space next to it.
  const visible = new Set(COLUMNS)
  // An unreadable row needs the space for its warning.
  if (
    requests.some((r) => r.unreadable) &&
    width - widths.method - UNREADABLE.length - 2 < minNameWidth
  )
    visible.delete("method")
  const nameWidth = () =>
    [...visible].reduce((left, column) => left - widths[column] - 1, width)
  for (const column of DROP_ORDER) {
    if (nameWidth() >= minNameWidth) break
    visible.delete(column)
  }

  const cell = (column: Column, text: string) =>
    column === "method" || column === "last"
      ? text.padEnd(widths[column])
      : text.padStart(widths[column])
  const method = (text: string) =>
    visible.has("method") ? `${cell("method", text)} ` : ""
  const statColumns = COLUMNS.filter(
    (column) => column !== "method" && visible.has(column),
  )

  return (
    <box style={{ flexDirection: "column", gap: 1, padding: 1 }}>
      <text fg={theme.textMuted}>
        Activity stats for requests inside this folder.
      </text>

      <box border={["bottom"]} borderColor={theme.borderSubtle}>
        <text fg={theme.textMuted} wrapMode="none">
          {method(HEADERS.method) +
            fit("Name", nameWidth()) +
            statColumns
              .map((column) => ` ${cell(column, HEADERS[column])}`)
              .join("")}
        </text>
      </box>

      {rows.map(({ r, cells }) => {
        const statusColor =
          r.successRate === null
            ? theme.textMuted
            : r.successRate >= 0.9
              ? theme.success
              : r.successRate >= 0.5
                ? theme.warning
                : theme.error
        const statColor = {
          method: theme.text,
          ok: statusColor,
          avg: r.avgTimeMs !== null ? theme.text : theme.textMuted,
          calls: theme.textMuted,
          last: theme.textMuted,
        }
        const methodText = method(cells.method)
        return (
          <text key={r.id} wrapMode="none">
            <span fg={methodColor(r.method, theme)}>{methodText}</span>
            {r.unreadable ? (
              <>
                <span fg={theme.textMuted}>
                  {fit(
                    r.name,
                    Math.min(
                      nameWidth(),
                      width - methodText.length - UNREADABLE.length - 1,
                    ),
                  )}
                </span>
                <span fg={theme.warning}> {UNREADABLE}</span>
              </>
            ) : (
              <>
                <span fg={r.callCount > 0 ? theme.text : theme.textMuted}>
                  {fit(r.name, nameWidth())}
                </span>
                {statColumns.map((column) => (
                  <span key={column} fg={statColor[column]}>
                    {` ${cell(column, cells[column])}`}
                  </span>
                ))}
              </>
            )}
          </text>
        )
      })}
    </box>
  )
}
