import { stringWidth } from "bun"
import { useEffect, useRef, useState, type RefObject } from "react"
import type { BoxRenderable, ScrollBoxRenderable } from "@opentui/core"
import { useKeyboard } from "@opentui/react"
import { useKeymap } from "@opentui/keymap/react"
import type { TimelineEntry as TimelineEntryType } from "../../schema"
import { shortMethod } from "../../format"
import { useTheme } from "../theme"
import { rowSpace, TimelineEntry } from "./TimelineEntry"
import {
  entryKey,
  entryMethod,
  entryResultsStatus,
  timelineDetails,
} from "./formatTimeline"

export function TimelineTab({
  entries,
  targetRef,
  focused,
  emptyText = "No timeline entries yet. Send a request to record history.",
  onOpenEntry,
  onPaneFocus,
}: {
  entries: TimelineEntryType[]
  /** Key of the entry to select once it has loaded. */
  targetRef?: RefObject<string | null>
  focused: boolean
  emptyText?: string
  onOpenEntry?: (entry: TimelineEntryType) => void
  onPaneFocus?: () => void
}) {
  const theme = useTheme()
  const keymap = useKeymap()
  const focusedRef = useRef(focused)
  focusedRef.current = focused
  const scrollRef = useRef<ScrollBoxRenderable | null>(null)
  const rowsRef = useRef<BoxRenderable | null>(null)
  const [containerWidth, setContainerWidth] = useState(0)

  const [selectedIdx, setSelectedIdx] = useState(0)
  // Keys can arrive before React commits the previous one.
  const selectedRef = useRef(0)
  const select = (index: number) => {
    selectedRef.current = index
    setSelectedIdx(index)
    scrollRef.current?.scrollChildIntoView(`tl-${index}`)
  }

  // A new send selects its entry, also when the history limit drops an old one.
  const newest = entries[0] && entryKey(entries[0])
  useEffect(() => {
    const target = targetRef?.current
      ? entries.findIndex((entry) => entryKey(entry) === targetRef.current)
      : -1
    select(Math.max(0, target))
    if (target >= 0) targetRef!.current = null
  }, [newest, entries.length])

  useKeyboard((key) => {
    if (!focusedRef.current) return
    if (entries.length === 0) return
    if (keymap.getData("app.overlay") !== "none") return

    const last = entries.length - 1
    const current = Math.min(selectedRef.current, last)
    const page = Math.max(1, (scrollRef.current?.viewport.height ?? 0) - 1)
    if (key.name === "up") select(current === 0 ? last : current - 1)
    else if (key.name === "down") select(current === last ? 0 : current + 1)
    else if (key.name === "pageup") select(Math.max(0, current - page))
    else if (key.name === "pagedown") select(Math.min(last, current + page))
    else if (key.name === "home") select(0)
    else if (key.name === "end") select(last)
    else if (key.name === "return") onOpenEntry?.(entries[current]!)
  })

  if (entries.length === 0) {
    return (
      <box style={{ flexGrow: 1, flexBasis: 0, minHeight: 0 }}>
        <text fg={theme.textMuted}> {emptyText}</text>
      </box>
    )
  }

  const methodWidth = Math.max(
    5,
    ...entries.map((entry) => stringWidth(shortMethod(entryMethod(entry)))),
  )
  const details = timelineDetails(
    entries,
    rowSpace(
      containerWidth,
      methodWidth,
      entries.some((entry) => entryResultsStatus(entry) !== null),
    ),
  )

  return (
    <scrollbox
      id="timeline-tab-scrollbox"
      ref={scrollRef}
      scrollY
      verticalScrollbarOptions={{
        trackOptions: {
          backgroundColor: theme.background,
          foregroundColor: theme.borderActive,
        },
      }}
      style={{ flexGrow: 1, minHeight: 0, flexBasis: 0 }}
    >
      <box
        ref={rowsRef}
        onSizeChange={() => setContainerWidth(rowsRef.current?.width ?? 0)}
        style={{ flexDirection: "column", width: "100%" }}
      >
        {entries.map((entry, idx) => (
          <TimelineEntry
            key={`${entry.timestamp}-${idx}`}
            id={`tl-${idx}`}
            entry={entry}
            isSelected={idx === selectedIdx}
            containerWidth={containerWidth}
            methodWidth={methodWidth}
            details={details[idx]!}
            onActivate={() => {
              onPaneFocus?.()
              select(idx)
              onOpenEntry?.(entry)
            }}
          />
        ))}
      </box>
    </scrollbox>
  )
}
