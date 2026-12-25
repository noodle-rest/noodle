import type { TimelineEntry as TimelineEntryType } from "../../schema"
import { MouseButton } from "@opentui/core"
import { useState } from "react"
import { stringWidth } from "bun"
import { relativeTime, shortMethod } from "../../format"
import { useTheme } from "../theme"
import {
  EXECUTION_STATUS_SYMBOLS,
  statusColor,
  truncateToWidth,
} from "../format"
import {
  entryMethod,
  entryIsError,
  entryMetrics,
  entryResultsStatus,
  entryStatus,
  entryTiming,
  formatRequestUrl,
} from "./formatTimeline"
import { methodColor } from "../formatRequest"

// Rows show TTFB and sizes only while the URL keeps this many columns.
const METRICS_URL_WIDTH = 40
const MIN_URL_WIDTH = 10

export function TimelineEntry({
  id,
  entry,
  isSelected,
  containerWidth,
  methodWidth,
  onActivate,
}: {
  id?: string
  entry: TimelineEntryType
  isSelected: boolean
  containerWidth: number
  methodWidth: number
  onActivate?: () => void
}) {
  const theme = useTheme()
  const [hovered, setHovered] = useState(false)
  const status = entryStatus(entry)
  const hasError = entryIsError(entry)
  const resultsStatus = entryResultsStatus(entry)

  const rowBg =
    isSelected || (hovered && onActivate) ? theme.backgroundElement : undefined
  const rowFg = isSelected ? theme.text : theme.textMuted

  const method = entryMethod(entry)
  const urlStr = formatRequestUrl(entry)
  // Padding (2), icon (2), method, and status (4); one column keeps the URL
  // apart from the text on the right.
  const free =
    containerWidth - 2 - 2 - (methodWidth + 1) - 4 - (resultsStatus ? 2 : 0) - 1
  const reltime = relativeTime(entry.timestamp)
  const timing = entryTiming(entry)
  // Narrow rows drop the duration of a cancelled send, then the timing.
  const base =
    // The status column already says ERR when there is no response.
    status === 0
      ? reltime
      : ([
          `${timing} ${reltime}`,
          ...(entry.cancelled ? [`cancelled ${reltime}`] : []),
        ].find((text) => free - text.length >= MIN_URL_WIDTH) ?? reltime)
  const urlSpace = free - base.length
  const metrics =
    entryMetrics(entry).find(
      (text) =>
        urlSpace - stringWidth(text) >=
        Math.min(stringWidth(urlStr), METRICS_URL_WIDTH),
    ) ?? ""
  const urlMaxLength =
    containerWidth > 0
      ? Math.max(MIN_URL_WIDTH, urlSpace - stringWidth(metrics))
      : 999

  return (
    <box
      id={id}
      style={{
        flexDirection: "column",
        backgroundColor: rowBg,
        overflow: "hidden",
      }}
      onMouseDown={
        onActivate
          ? (event) => {
              if (event.button !== MouseButton.LEFT) return
              onActivate()
              event.stopPropagation()
            }
          : undefined
      }
      onMouseOver={onActivate ? () => setHovered(true) : undefined}
      onMouseOut={onActivate ? () => setHovered(false) : undefined}
    >
      <box
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          paddingLeft: 1,
          paddingRight: 1,
          overflow: "hidden",
        }}
      >
        <box
          style={{
            flexDirection: "row",
            flexShrink: 1,
            minWidth: 0,
            overflow: "hidden",
          }}
        >
          <text fg={rowFg} style={{ marginRight: 1 }}>
            ⏎
          </text>
          <box style={{ width: methodWidth, marginRight: 1 }}>
            <text fg={methodColor(method, theme)}>{shortMethod(method)}</text>
          </box>
          <box style={{ width: 3, marginRight: 1 }}>
            {status !== null ? (
              <text
                fg={status === 0 ? theme.error : statusColor(status, theme)}
              >
                {status === 0 ? "ERR" : status}
              </text>
            ) : (
              <text fg={theme.textMuted}>---</text>
            )}
          </box>
          {resultsStatus ? (
            <text fg={theme[resultsStatus]} style={{ marginRight: 1 }}>
              {EXECUTION_STATUS_SYMBOLS[resultsStatus]}
            </text>
          ) : null}
          <text
            fg={theme.text}
            wrapMode="none"
            style={{ flexShrink: 1, minWidth: MIN_URL_WIDTH }}
          >
            {truncateToWidth(urlStr, urlMaxLength)}
          </text>
        </box>
        <text
          fg={hasError && status !== 0 ? theme.error : theme.textMuted}
          wrapMode="none"
          style={{ flexShrink: 0 }}
        >
          {metrics + base}
        </text>
      </box>
    </box>
  )
}
