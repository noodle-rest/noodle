import { jsonLanguage } from "@codemirror/lang-json"
import { classHighlighter, highlightCode } from "@lezer/highlight"
import { ArrowDown, Search, X } from "lucide-react"
import {
  useDeferredValue,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react"
import { STREAM_EVENT_LIMIT } from "../../../src/executionBounds"
import { isNdjsonResponse } from "../../../src/ndjson"
import { formatSize } from "../../../src/ui/format"
import { BodyActions, type ResponseActions } from "./BodyActions"
import type { ShownResponse } from "./bodyView"
import { bodyLanguage, formatBody } from "./formatBody"
import { ResponseBody } from "./ResponseBody"
import {
  createLineReader,
  matching,
  ROW,
  rowAt,
  topOf,
  type Message,
} from "./stream"
import { elapsed, spaced } from "./units"

/** Rows outside the view that are ready, so that scrolling shows no gaps. */
const SPARE = 10
/** --body-controls in panes.css. */
const BODY_CONTROLS = 62
/** How much of a text goes into a row; more does not fit in the widest window. */
const SHOWN_LENGTH = 500
const NO_HEADERS = {}
const NO_EVENTS: Message[] = []

const counted = (count: number, word: string) =>
  `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`

/** The events of an event stream, or the lines of NDJSON. Only the rows in view are on the page. */
export function StreamList({
  response,
  actions,
  live,
  complete,
}: {
  response: ShownResponse
  actions: ResponseActions
  /** More can arrive. */
  live: boolean
  /** All of it arrived, so the last line is whole. */
  complete: boolean
}) {
  const { body } = response
  // Undefined for NDJSON. A stream can start with comments, before any event.
  const events = isNdjsonResponse(response.headers)
    ? undefined
    : (response.events ?? NO_EVENTS)
  const [readLines] = useState(createLineReader)
  const messages = useMemo<readonly Message[]>(
    () => events ?? readLines(body, complete),
    [events, body, complete],
  )
  const word = events ? "event" : "line"
  const invalid = useMemo(
    () =>
      events ? 0 : messages.filter((it) => "error" in it && it.error).length,
    [messages],
  )

  /** Undefined while the filter is closed. */
  const [filter, setFilter] = useState<string>()
  const wanted = useDeferredValue(filter?.trim())
  const found = useMemo(
    () => (wanted ? matching(messages, wanted) : undefined),
    [messages, wanted],
  )
  const count = found?.length ?? messages.length
  const messageAt = (row: number) => found?.[row] ?? row

  /** The open messages, with the height of what each one shows. */
  const [opened, setOpened] = useState<ReadonlyMap<number, number>>(new Map())
  const open = useMemo(
    () =>
      [...opened]
        .map(
          ([message, height]) =>
            [found ? found.indexOf(message) : message, height] as const,
        )
        .filter(([row]) => row >= 0)
        .toSorted(([a], [b]) => a - b),
    [opened, found],
  )
  /** The selected message. */
  const [selected, setSelected] = useState<number>()
  /** Whether the end stays in view while more arrives. */
  const [follows, setFollows] = useState(live)
  /** How many messages there were when the end left the view. */
  const [seen, setSeen] = useState(messages.length)
  const list = useRef<HTMLDivElement>(null)
  const [view, setView] = useState({ top: 0, height: 0 })

  const total = topOf(count, open)
  const from = Math.max(0, rowAt(view.top, open) - SPARE)
  const to = Math.min(count, rowAt(view.top + view.height, open) + SPARE)

  const measure = () => {
    const { scrollTop, clientHeight } = list.current!
    setView((before) =>
      before.top === scrollTop && before.height === clientHeight
        ? before
        : { top: scrollTop, height: clientHeight },
    )
  }
  useLayoutEffect(() => {
    const observer = new ResizeObserver(measure)
    observer.observe(list.current!)
    return () => observer.disconnect()
  }, [])
  // Before it is drawn, so that new rows never show below the view first.
  useLayoutEffect(() => {
    if (follows) list.current!.scrollTo(0, list.current!.scrollHeight)
    measure()
  }, [follows, total, view.height])

  const stay = () => {
    if (follows) setSeen(messages.length)
    setFollows(false)
  }
  const onScroll = () => {
    const { scrollTop, scrollHeight, clientHeight } = list.current!
    if (scrollTop + clientHeight > scrollHeight - ROW / 2) setFollows(true)
    // New rows also move the end away, but not the view.
    else if (scrollTop < view.top) stay()
    measure()
  }
  /** The message that was just opened, until what it shows is in view. */
  const unread = useRef<number>(undefined)
  const show = (row: number, message: number, height: number) => {
    setOpened((all) =>
      !all.has(message) || all.get(message) === height
        ? all
        : new Map(all).set(message, height),
    )
    if (unread.current !== message || !height) return
    unread.current = undefined
    const top = topOf(row, open)
    const { scrollTop, clientHeight } = list.current!
    const lowest = top + ROW + height + BODY_CONTROLS - clientHeight
    if (lowest > scrollTop) list.current!.scrollTo(0, Math.min(top, lowest))
  }
  const toggle = (message: number) => {
    setSelected(message)
    // What someone reads must not move away.
    stay()
    unread.current = message
    setOpened((all) => {
      const next = new Map(all)
      if (!next.delete(message)) next.set(message, 0)
      return next
    })
  }
  const select = (row: number) => {
    setSelected(messageAt(row))
    stay()
    const top = topOf(row, open)
    const { scrollTop, clientHeight } = list.current!
    const lowest = top + ROW + BODY_CONTROLS - clientHeight
    if (top < scrollTop) list.current!.scrollTo(0, top)
    else if (lowest > scrollTop) list.current!.scrollTo(0, lowest)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    // Not the keys of an open message, whose text has a cursor.
    if (event.target !== list.current || !count) return
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const { key } = event
    const at =
      selected === undefined ? -1 : found ? found.indexOf(selected) : selected
    if (key === "Enter" || key === " ") {
      event.preventDefault()
      if (at >= 0) toggle(selected!)
      return
    }
    const page = Math.max(1, Math.floor(view.height / ROW) - 2)
    const step = {
      ArrowUp: -1,
      ArrowDown: 1,
      PageUp: -page,
      PageDown: page,
      Home: -count,
      End: count,
    }[key]
    if (!step) return
    event.preventDefault()
    // Without a selected row, from the ones in view: the last, or the first.
    const first = rowAt(list.current!.scrollTop, open) - 1
    const start = at >= 0 ? at : follows ? count : first
    select(Math.min(count - 1, Math.max(0, start + step)))
    if (key === "End") setFollows(true)
  }
  const closeFilter = () => {
    setFilter(undefined)
    list.current!.focus()
  }

  const lastInView = rowAt(view.top + view.height - BODY_CONTROLS, open)
  const news = Math.max(seen, (messageAt(lastInView) ?? 0) + 1)
  const unseen = follows
    ? 0
    : found
      ? found.filter((message) => message >= news).length
      : messages.length - news
  return (
    <>
      <div className="stream">
        <div
          ref={list}
          className="stream-list"
          role="tree"
          aria-label={events ? "Events" : "Lines"}
          aria-activedescendant={
            selected === undefined ? undefined : `message-${selected}`
          }
          // For the Tab key in a dialog; the panes handle that key themselves.
          tabIndex={0}
          onScroll={onScroll}
          onKeyDown={onKeyDown}
        >
          <div style={{ height: total }}>
            <div style={{ transform: `translateY(${topOf(from, open)}px)` }}>
              {Array.from({ length: Math.max(0, to - from) }, (_, index) => {
                const row = from + index
                const message = messageAt(row)
                return (
                  <Row
                    key={message}
                    id={`message-${message}`}
                    message={messages[message]!}
                    number={message + 1}
                    row={row}
                    count={count}
                    isSelected={message === selected}
                    isOpen={opened.has(message)}
                    onToggle={() => {
                      list.current!.focus()
                      toggle(message)
                    }}
                    onHeight={(height) => show(row, message, height)}
                  />
                )
              })}
            </div>
          </div>
          {!count && (
            <p className="empty">
              {messages.length
                ? `No ${word} contains this text.`
                : live
                  ? `Waiting for the first ${word}`
                  : `The response has no ${word}s.`}
            </p>
          )}
        </div>
      </div>
      <BodyActions response={response} actions={actions}>
        {unseen > 0 && (
          <button
            type="button"
            className="unseen"
            onClick={() => setFollows(true)}
          >
            <ArrowDown size={12} />
            {counted(unseen, `new ${word}`)}
          </button>
        )}
        {filter !== undefined ? (
          <div className="filter">
            <Search size={12} />
            <input
              data-action="response_query"
              aria-label={`Filter ${word}s`}
              placeholder={`Filter ${word}s`}
              autoFocus
              value={filter}
              onChange={(event) => {
                setFilter(event.target.value)
                if (!follows) list.current!.scrollTo(0, 0)
              }}
              onKeyDown={(event) => {
                if (!/^(Escape|Enter|ArrowDown)$/.test(event.key)) return
                // In a dialog, the first two would close it.
                event.preventDefault()
                if (event.key === "Escape") closeFilter()
                else list.current!.focus()
              }}
            />
            <span>
              {found && `${found.length.toLocaleString("en-US")} of `}
              {counted(messages.length, word)}
            </span>
            <button
              type="button"
              className="icon-button"
              aria-label="Close filter"
              title="Close filter  Esc"
              onClick={closeFilter}
            >
              <X size={12} />
            </button>
          </div>
        ) : (
          messages.length > 0 && (
            <button
              type="button"
              className="count"
              data-action="response_query"
              aria-label={`Filter ${counted(messages.length, word)}`}
              title={actions.withKey(`Filter ${word}s`, "response_query")}
              onClick={() => setFilter("")}
            >
              <Search size={12} />
              <span className="name">
                {!events &&
                  messages.length >= STREAM_EVENT_LIMIT &&
                  "The first "}
                {counted(messages.length, word)}
                {invalid > 0 && (
                  <>
                    , <span className="invalid">{invalid} invalid</span>
                  </>
                )}
              </span>
            </button>
          )
        )}
      </BodyActions>
    </>
  )
}

/** The start of a message on one line, with the colors of JSON. */
function oneLine(data: string): ReactNode {
  const text = data.slice(0, SHOWN_LENGTH)
  if (bodyLanguage(text, NO_HEADERS) !== "json") return text
  const parts: ReactNode[] = []
  highlightCode(
    text,
    jsonLanguage.parser.parse(text),
    classHighlighter,
    (code, classes) =>
      parts.push(
        classes ? (
          <span key={parts.length} className={classes}>
            {code}
          </span>
        ) : (
          code
        ),
      ),
    () => parts.push(" "),
  )
  return parts
}

function Row({
  id,
  message,
  number,
  row,
  count,
  isSelected,
  isOpen,
  onToggle,
  onHeight,
}: {
  id: string
  message: Message
  /** Its place among all messages, from 1. */
  number: number
  row: number
  count: number
  isSelected: boolean
  isOpen: boolean
  onToggle: () => void
  onHeight: (height: number) => void
}) {
  const isLine = "line" in message
  const error = isLine ? message.error : undefined
  const { data } = message
  const name = isLine ? undefined : message.event.slice(0, SHOWN_LENGTH)
  const text = useMemo(() => oneLine(data), [data])
  const size = useMemo(() => formatSize(new Blob([data]).size), [data])
  return (
    <div
      id={id}
      role="treeitem"
      aria-expanded={isOpen}
      aria-selected={isSelected}
      aria-setsize={count}
      aria-posinset={row + 1}
    >
      <div className={isLine ? "message line" : "message"} onClick={onToggle}>
        <span className="at">
          {isLine
            ? message.line
            : // The history does not save the time.
              message.timeMs === undefined
              ? number
              : elapsed(message.timeMs)}
        </span>
        {!isLine && (
          <span className="event" title={name}>
            {name}
          </span>
        )}
        <code>{text}</code>
        {error && <span className="invalid">Invalid JSON</span>}
        <span className="size">{spaced(size)}</span>
      </div>
      {isOpen && <Details message={message} onHeight={onHeight} />}
    </div>
  )
}

/** All of one message, with its JSON formatted. */
function Details({
  message,
  onHeight,
}: {
  message: Message
  onHeight: (height: number) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const report = useRef(onHeight)
  report.current = onHeight
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() =>
      report.current(box.current!.offsetHeight),
    )
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])
  const { data } = message
  const text = useMemo(() => formatBody(data, NO_HEADERS) ?? data, [data])
  return (
    <div className="details" ref={box}>
      {"line" in message
        ? message.error && <p className="invalid">{message.error}</p>
        : (message.id || message.retry !== undefined) && (
            <p>
              {message.id && (
                <>
                  id <code>{message.id}</code>
                </>
              )}
              {message.retry !== undefined && (
                <>
                  retry <code>{message.retry} ms</code>
                </>
              )}
            </p>
          )}
      <ResponseBody
        text={text}
        raw={data}
        headers={NO_HEADERS}
        label="Message"
      />
    </div>
  )
}
