import {
  MouseButton,
  type BoxRenderable,
  type MouseEvent,
  type ScrollBoxRenderable,
} from "@opentui/core"
import { stringWidth } from "bun"
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react"
import { truncateToWidth } from "./format"
import { methodColor } from "./formatRequest"
import { scrollByKey } from "./overlays/scrollByKey"
import type { Theme } from "./theme"
import { relativeTime, shortMethod } from "./timeline/formatTimeline"
import {
  computeFolderActivity,
  type FolderActivity,
  type RequestHistory,
} from "./useFolderActivity"

const LABEL_WIDTH = 13
const GAP = 2
const MIN_BAR_WIDTH = 10

export interface ActivityTarget {
  requestId: string
  /** Key of the history entry to show, for a failure. */
  entryKey?: string
}

/** What the app and its keymap share with the Activity tab. */
export interface FolderActivityControls {
  /** The active environment; null shows the sends without one. */
  environment: string | null
  open: (target: ActivityTarget) => void
  /** Set while the tab is mounted. */
  selectionRef: RefObject<{
    move: (key: string) => boolean
    open: () => void
  } | null>
}

type RequestColumn = "method" | "time" | "slowest" | "bar" | "last"
type FailureColumn = "method" | "last"

// Columns to hide when the text next to them gets narrower than this.
const REQUEST_COLUMNS: [RequestColumn, number][] = [
  ["slowest", 32],
  ["bar", 24],
  ["last", 16],
  ["method", 12],
  ["time", 8],
]
const FAILURE_COLUMNS: [FailureColumn, number][] = [
  ["method", 28],
  ["last", 24],
]

/** Hides columns, least important first; `rest` is left for the text. */
function fitColumns<C extends string>(
  widths: Record<C, number>,
  order: [C, number][],
  textWidth: number,
  width: number,
): Record<C, number> & { rest: number } {
  const fitted = { ...widths }
  const rest = () =>
    order.reduce(
      (left, [column]) => (fitted[column] ? left - fitted[column] - GAP : left),
      width,
    )
  for (const [column, minimum] of order)
    if (rest() < Math.min(textWidth, minimum)) fitted[column] = 0
  return { ...fitted, rest: Math.max(0, rest()) }
}

function ms(value: number): string {
  const rounded = Math.round(value)
  return rounded < 1000 ? `${rounded}ms` : `${(rounded / 1000).toFixed(1)}s`
}

function fit(text: string, width: number): string {
  const fitted = truncateToWidth(text, width)
  return fitted + " ".repeat(Math.max(0, width - stringWidth(fitted)))
}

const widest = (texts: string[]) =>
  Math.max(0, ...texts.map((text) => stringWidth(text)))

/** A piece of a row: text and color. */
type Segment = [text: string, color: string]

/** Keeps the shown columns apart and drops the hidden, zero-width ones. */
const joinColumns = (columns: [width: number, ...Segment[]][]): Segment[] =>
  columns
    .filter(([width]) => width > 0)
    .flatMap(([, ...segments], index) =>
      index > 0 ? [[" ".repeat(GAP), ""] as Segment, ...segments] : segments,
    )

function requestLines(
  requests: FolderActivity["requests"],
  width: number,
  theme: Theme,
): Segment[][] {
  const cells = requests.map((request) => ({
    method: shortMethod(request.method),
    time:
      request.state !== "sent"
        ? ""
        : request.typicalMs === null
          ? "\u2014"
          : ms(request.typicalMs),
    slowest: request.slowestMs === null ? "" : `max ${ms(request.slowestMs)}`,
    last: request.lastSent === null ? "" : relativeTime(request.lastSent),
  }))
  const slowestTypical = Math.max(0, ...requests.map((r) => r.typicalMs ?? 0))
  const nameWidth = widest(requests.map(({ name }) => name))
  const columns = fitColumns(
    {
      method: widest(cells.map(({ method }) => method)),
      time: widest(cells.map(({ time }) => time)),
      slowest: widest(cells.map(({ slowest }) => slowest)),
      bar: requests.some((r) => r.typicalMs !== null) ? MIN_BAR_WIDTH : 0,
      last: widest(cells.map(({ last }) => last)),
    },
    REQUEST_COLUMNS,
    nameWidth,
    width,
  )
  const name = Math.min(nameWidth, columns.rest)
  // The bar takes what the names leave.
  const track = columns.bar && columns.bar + columns.rest - name

  return requests.map((request, index) => {
    const cell = cells[index]!
    const method: [number, Segment] = [
      columns.method,
      [fit(cell.method, columns.method), methodColor(request.method, theme)],
    ]
    // These have their own section, which already says it.
    if (request.state === "never-sent")
      return joinColumns([method, [name, [request.name, theme.text]]])
    if (request.state !== "sent") {
      const [state, color] = {
        unreadable: ["unreadable", theme.warning],
        "no-saved-sends": ["no saved sends", theme.textMuted],
      }[request.state] as Segment
      const free = width - (columns.method && columns.method + GAP)
      const stateName = Math.max(0, Math.min(name, free - GAP - state.length))
      return joinColumns([
        method,
        [stateName, [fit(request.name, stateName), theme.textMuted]],
        [1, [truncateToWidth(state, free), color]],
      ])
    }
    const { typicalMs } = request
    const bar =
      typicalMs === null || track === 0
        ? 0
        : slowestTypical > 0
          ? Math.max(1, Math.round((typicalMs / slowestTypical) * track))
          : 1
    return joinColumns([
      method,
      [name, [fit(request.name, name), theme.text]],
      [
        columns.time,
        [
          fit(cell.time, columns.time),
          typicalMs === null ? theme.textMuted : theme.text,
        ],
      ],
      [columns.slowest, [fit(cell.slowest, columns.slowest), theme.textMuted]],
      [
        track,
        ["\u2501".repeat(bar), theme.info],
        [(bar ? "\u2500" : " ").repeat(track - bar), theme.borderSubtle],
      ],
      [columns.last, [cell.last, theme.textMuted]],
    ])
  })
}

function failureLines(
  failures: FolderActivity["failures"],
  width: number,
  theme: Theme,
): Segment[][] {
  const cells = failures.map((failure) => ({
    method: shortMethod(failure.method),
    last: relativeTime(failure.timestamp),
  }))
  const nameWidth = widest(failures.map(({ name }) => name))
  const reasonWidth = widest(failures.map(({ reason }) => reason))
  const columns = fitColumns(
    {
      method: widest(cells.map(({ method }) => method)),
      last: widest(cells.map(({ last }) => last)),
    },
    FAILURE_COLUMNS,
    nameWidth + GAP + reasonWidth,
    width,
  )
  // A long name leaves the reason at least half of the space.
  const free = Math.max(0, columns.rest - GAP)
  const name = Math.min(
    nameWidth,
    free - Math.min(reasonWidth, Math.ceil(free / 2)),
  )
  return failures.map((failure, index) => {
    const cell = cells[index]!
    return joinColumns([
      [columns.last, [fit(cell.last, columns.last), theme.textMuted]],
      [
        columns.method,
        [fit(cell.method, columns.method), methodColor(failure.method, theme)],
      ],
      [name, [fit(failure.name, name), theme.text]],
      [
        free - name,
        [truncateToWidth(failure.reason, free - name), theme.error],
      ],
    ])
  })
}

function summaryLines(
  activity: FolderActivity,
  environment: string | null,
  theme: Theme,
): Segment[][] {
  const { requests, sentRequests, completed, succeeded, limited } = activity
  const label = (text: string): Segment => [
    text.padEnd(LABEL_WIDTH),
    theme.textMuted,
  ]
  const rate = completed > 0 ? succeeded / completed : 0
  // Rounding must not hide the last failures.
  const percent = rate < 1 ? Math.min(99, Math.round(rate * 100)) : 100
  return [
    [label("Environment"), [environment ?? "No environment", theme.text]],
    [
      label("Sent"),
      [
        `${sentRequests} of ${requests.length} request${requests.length === 1 ? "" : "s"}`,
        theme.text,
      ],
    ],
    completed === 0
      ? [label("Success"), ["no completed sends", theme.textMuted]]
      : [
          label("Success"),
          [
            `${percent}%`,
            rate >= 0.9
              ? theme.success
              : rate >= 0.5
                ? theme.warning
                : theme.error,
          ],
          [
            // Older sends are evicted at the limit.
            ` of ${completed}${limited ? "+" : ""} saved send${completed === 1 && !limited ? "" : "s"}`,
            theme.text,
          ],
        ],
  ]
}

function ActivityLine({
  id,
  segments,
  width,
  selected = false,
  theme,
  onActivate,
}: {
  id?: string
  segments: Segment[]
  width: number
  selected?: boolean
  theme: Theme
  onActivate?: (event: MouseEvent) => void
}) {
  const [hovered, setHovered] = useState(false)
  const highlighted = selected || (hovered && onActivate !== undefined)
  // Dim colors are hard to read on the highlight of many themes.
  const raise = (color: string) =>
    color === theme.borderSubtle
      ? theme.textMuted
      : color === theme.textMuted
        ? theme.text
        : color
  let left = width
  return (
    <box
      id={id}
      style={{
        backgroundColor: highlighted ? theme.backgroundElement : undefined,
      }}
      onMouseDown={
        onActivate
          ? (event) => {
              if (event.button !== MouseButton.LEFT) return
              onActivate(event)
            }
          : undefined
      }
      onMouseOver={onActivate ? () => setHovered(true) : undefined}
      onMouseOut={onActivate ? () => setHovered(false) : undefined}
    >
      <text wrapMode="none">
        {segments.map(([text, color], index) => {
          const shown = truncateToWidth(text, left)
          left -= stringWidth(shown)
          return (
            <span
              key={index}
              fg={(highlighted ? raise(color) : color) || theme.text}
            >
              {shown}
            </span>
          )
        })}
      </text>
    </box>
  )
}

export function FolderActivityTab({
  histories,
  maxEntries,
  controls,
  scrollRef,
  focused,
  theme,
}: {
  histories: RequestHistory[] | null
  maxEntries: number
  controls: FolderActivityControls
  scrollRef: RefObject<ScrollBoxRenderable | null>
  focused: boolean
  theme: Theme
}) {
  const { environment, selectionRef } = controls
  const ref = useRef<BoxRenderable | null>(null)
  const [measured, setMeasured] = useState(0)
  const width = Math.max(0, measured - 2)
  const activity = useMemo(
    () =>
      histories && computeFolderActivity(histories, environment, maxEntries),
    [histories, environment, maxEntries],
  )
  const hasHistory = histories?.some(({ sends }) => sends?.length !== 0)
  const [listed, unsent] = useMemo(() => {
    const requests = activity?.requests ?? []
    return [
      requests.filter(({ state }) => state !== "never-sent"),
      requests.filter(({ state }) => state === "never-sent"),
    ]
  }, [activity])

  // In the order of the sections.
  const rows = useMemo(() => {
    if (!activity || !hasHistory) return []
    const requestRow = ({ id }: { id: string }) => ({
      id: `activity-request-${id}`,
      target: { requestId: id } as ActivityTarget,
    })
    return [
      ...listed.map(requestRow),
      ...activity.failures.map(({ requestId, key }) => ({
        id: `activity-failure-${requestId}-${key}`,
        target: { requestId, entryKey: key },
      })),
      ...unsent.map(requestRow),
    ]
  }, [activity, hasHistory, listed, unsent])
  const [selectedId, setSelectedId] = useState<string>()
  // Keys can arrive before React commits the previous one.
  const selectedIdRef = useRef(selectedId)
  const indexOf = (id: string | undefined) =>
    Math.max(
      0,
      rows.findIndex((row) => row.id === id),
    )
  const select = (index: number) => {
    const row = rows[Math.max(0, Math.min(rows.length - 1, index))]
    if (!row) return
    selectedIdRef.current = row.id
    setSelectedId(row.id)
    // The first and last row also show what is above and below them.
    if (row === rows[0]) scrollByKey(scrollRef.current, "home")
    else if (row === rows.at(-1)) scrollByKey(scrollRef.current, "end")
    else scrollRef.current?.scrollChildIntoView(row.id)
  }

  useLayoutEffect(() => {
    selectionRef.current = {
      move: (key) => {
        if (rows.length === 0) return scrollByKey(scrollRef.current, key)
        const page = Math.max(1, (scrollRef.current?.viewport.height ?? 0) - 1)
        const steps: Record<string, number> = {
          up: -1,
          down: 1,
          pageup: -page,
          pagedown: page,
          home: -rows.length,
          end: rows.length,
        }
        const step = steps[key]
        if (step === undefined) return false
        select(indexOf(selectedIdRef.current) + step)
        return true
      },
      open: () => {
        const row = rows[indexOf(selectedIdRef.current)]
        if (row) controls.open(row.target)
      },
    }
    return () => {
      selectionRef.current = null
    }
  })

  // A new send or another environment can move or remove the selected row.
  const shownEnvironment = useRef(environment)
  useEffect(() => {
    const id = selectedIdRef.current
    const switched = shownEnvironment.current !== environment
    shownEnvironment.current = environment
    if (switched || (id && !rows.some((row) => row.id === id)))
      select(indexOf(id))
  }, [environment, rows])

  const selectedIndex = focused ? indexOf(selectedId) : -1
  const note = (text: string) => (
    <text fg={theme.textMuted} wrapMode="none">
      {truncateToWidth(text, width)}
    </text>
  )
  const renderRows = (lines: Segment[][], offset: number) =>
    lines.map((segments, index) => {
      const row = rows[offset + index]!
      return (
        <ActivityLine
          key={row.id}
          id={row.id}
          segments={segments}
          width={width}
          selected={offset + index === selectedIndex}
          theme={theme}
          onActivate={(event) => {
            controls.open(row.target)
            // The pane would take the focus back.
            event.stopPropagation()
          }}
        />
      )
    })

  return (
    <box
      ref={ref}
      onSizeChange={() => setMeasured(ref.current?.width ?? 0)}
      style={{ flexDirection: "column", width: "100%", gap: 1, padding: 1 }}
    >
      {note("Manual sends only, not Runner or CLI")}
      {!activity ? (
        note("Loading...")
      ) : activity.requests.length === 0 ? (
        note("No requests in this folder.")
      ) : !hasHistory ? (
        note("No activity yet. Send a request to see its results.")
      ) : (
        <>
          <box style={{ flexDirection: "column" }}>
            {summaryLines(activity, environment, theme).map(
              (segments, index) => (
                <ActivityLine
                  key={index}
                  segments={segments}
                  width={width}
                  theme={theme}
                />
              ),
            )}
          </box>
          {activity.onlyElsewhere ? (
            <box style={{ flexDirection: "column" }}>
              {note(
                environment
                  ? `No saved sends in ${environment}.`
                  : "No saved sends without an environment.",
              )}
              {note("Other environments have some.")}
            </box>
          ) : null}
          {listed.length > 0 ? (
            <box style={{ flexDirection: "column" }}>
              {renderRows(requestLines(listed, width, theme), 0)}
            </box>
          ) : null}
          {activity.failures.length > 0 ? (
            <box style={{ flexDirection: "column" }}>
              {note("Recent failures")}
              {renderRows(
                failureLines(activity.failures, width, theme),
                listed.length,
              )}
            </box>
          ) : null}
          {unsent.length > 0 ? (
            <box style={{ flexDirection: "column" }}>
              {note("Never sent")}
              {renderRows(
                requestLines(unsent, width, theme),
                listed.length + activity.failures.length,
              )}
            </box>
          ) : null}
        </>
      )}
    </box>
  )
}
