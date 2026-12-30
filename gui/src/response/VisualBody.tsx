import {
  Check,
  ChevronRight,
  Copy,
  Download,
  Funnel,
  ListChecks,
} from "lucide-react"
import {
  useContext,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react"
import {
  parseVisualBody,
  visualSummary,
  type VisualBody as Parsed,
  type VisualNode,
} from "../../../src/ui/responseVisual"
import type { LargeValue } from "../../../src/ui/largeValue"
import { useCopied } from "../components/useCopied"
import { textScale } from "../theme"
import { BodyActions, type ResponseActions } from "./BodyActions"
import { BodyFilter, matchCount } from "./BodyFilter"
import type { ShownResponse } from "./bodyView"
import { RowDetails } from "./RowDetails"
import { topOf } from "./stream"
import { spaced } from "./units"
import { useRowsInView } from "./useRowsInView"
import {
  CHECK_LABEL,
  valueOfRow,
  type OpenChecks,
  type TellValue,
} from "./checkValue"
import { VALUE_BUTTONS, ValueActionsContext } from "./valueActions"
import {
  indentOf,
  pathOf,
  valueClass,
  valueText,
  visualRows,
  type VisualRow,
} from "./visualRows"

/** The height of a closed row; .node in visual.css. */
const VISUAL_ROW = 28
/** The width of a character at the default size, and of what is beside the name and the value. */
const CHAR = 7.9
const BESIDE = 76
/** How much of a text goes into a row; more does not fit in the widest window. */
const SHOWN_LENGTH = 500

const FILTER = "Filter names and values"

interface State {
  /** The open rows, with the height of what a long value shows. */
  opened: ReadonlyMap<number, number>
  selected?: number
  /** Undefined while the filter is closed. */
  filter?: string
  /** What was opened and closed since this filter. */
  turned: ReadonlyMap<number, boolean>
}
interface Session {
  id: number
  body: string
  parsed: Parsed
  state: State
}

const NONE: ReadonlyMap<number, boolean> = new Map()

/** What was open in each response, by its headers, for when it shows again. */
const sessions = new WeakMap<object, Session>()
let lastId = 0

function sessionOf({ body, headers }: ShownResponse): Session {
  const saved = sessions.get(headers)
  if (saved?.body === body) return saved
  const parsed = parseVisualBody(body)
  const opened = new Map(parsed.kind === "success" ? [[parsed.root.id, 0]] : [])
  const session = {
    id: ++lastId,
    body,
    parsed,
    state: { opened, turned: NONE },
  }
  sessions.set(headers, session)
  return session
}

/** JSON or XML as rows that open, and the items of a list as a table. */
export function VisualBody({
  response,
  actions,
  onValue,
}: {
  response: ShownResponse
  actions: ResponseActions
  /** Gets the value of the selected row of JSON. */
  onValue?: TellValue
}) {
  const session = sessionOf(response)
  const { parsed } = session
  if (parsed.kind === "success")
    return (
      <VisualTree
        key={session.id}
        root={parsed.root}
        session={session}
        response={response}
        actions={actions}
        onValue={onValue}
      />
    )
  return (
    <>
      <p className="empty">{parsed.message}</p>
      <BodyActions response={response} actions={actions} />
    </>
  )
}

function VisualTree({
  root,
  session,
  response,
  actions,
  onValue,
}: {
  root: VisualNode
  session: Session
  response: ShownResponse
  actions: ResponseActions
  onValue?: TellValue
}) {
  const isJson = !response.body.trimStart().startsWith("<")
  const [state, setState] = useState(session.state)
  useEffect(() => {
    session.state = state
  }, [session, state])
  const { opened, selected, filter, turned } = state
  const change = (next: Partial<State>) =>
    setState((before) => ({ ...before, ...next }))

  const needle = useDeferredValue((filter ?? "").trim().toLowerCase())
  const { rows, matches } = useMemo(
    () => visualRows(root, new Set(opened.keys()), needle, turned),
    [root, opened, needle, turned],
  )
  const open = useMemo(
    () =>
      rows.flatMap(({ node }, row) => {
        const height = node.kind === "value" && opened.get(node.id)
        return height ? [[row, height] as const] : []
      }),
    [rows, opened],
  )
  const { list, view, measure, reveal, total, from, to, steps } = useRowsInView(
    rows.length,
    open,
    VISUAL_ROW,
  )

  const char = CHAR * textScale()
  const canOpen = ({ node, depth, nameLength }: VisualRow) => {
    if (node.kind !== "value") return node.children.length > 0
    if (node.large || opened.has(node.id)) return true
    // The name takes at most 40% of the row.
    const name = Math.min(
      Math.max(node.label.length, nameLength) * char,
      view.width * 0.4,
    )
    const value = node.value.length * char
    return indentOf(depth) + name + value + BESIDE > view.width
  }
  /** The value that was just opened, until all of it is in view. */
  const unread = useRef<number>(undefined)
  const toggle = (row: VisualRow) => {
    const { node, isOpen } = row
    change({ selected: node.id })
    if (!canOpen(row)) return
    if (needle && node.kind !== "value")
      return change({ turned: new Map(turned).set(node.id, !isOpen) })
    const next = new Map(opened)
    if (!next.delete(node.id)) next.set(node.id, 0)
    unread.current = node.id
    change({ opened: next })
  }
  const show = (row: number, id: number, height: number) => {
    setState((before) =>
      !before.opened.has(id) || before.opened.get(id) === height
        ? before
        : { ...before, opened: new Map(before.opened).set(id, height) },
    )
    if (unread.current !== id || !height) return
    unread.current = undefined
    reveal(row, height)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    // Not the keys of an open value, whose text has a cursor.
    if (event.target !== list.current || !rows.length) return
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const at = rows.findIndex(({ node }) => node.id === selected)
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      if (at >= 0) toggle(rows[at]!)
      return
    }
    const step = steps[event.key]
    if (!step) return
    event.preventDefault()
    const next = Math.min(rows.length - 1, Math.max(0, at + step))
    change({ selected: rows[next]!.node.id })
    reveal(next)
  }
  const path = useMemo(() => {
    const at = rows.findIndex(({ node }) => node.id === selected)
    // The names of XML make no JSONPath.
    return isJson && at >= 0 ? pathOf(rows, at) : undefined
  }, [rows, selected, isJson])
  useEffect(() => {
    if (!onValue || !isJson) return
    const at = rows.findIndex(({ node }) => node.id === selected)
    onValue(at < 0 ? undefined : valueOfRow(rows, at))
    return () => onValue(undefined)
  }, [rows, selected, isJson, onValue])
  const [copiedPath, setCopiedPath] = useCopied<string>()
  const copyPath = () => {
    list.current!.focus()
    navigator.clipboard.writeText(path!).then(
      () => setCopiedPath(path),
      () => setCopiedPath(undefined),
    )
  }
  const { atValue } = useContext(ValueActionsContext)
  const hasLarge = rows.some(({ node }) => node.id === selected && node.large)
  useEffect(() => {
    if (!hasLarge) return
    atValue("row")
    return () => atValue(undefined)
  }, [hasLarge, atValue])
  const setFilter = (filter?: string) => {
    change({ filter, turned: NONE })
    list.current!.scrollTo(0, 0)
  }

  return (
    <>
      <div className="stream">
        <div
          ref={list}
          className="stream-list visual"
          role="tree"
          aria-label="Response values"
          aria-activedescendant={
            selected === undefined ? undefined : `value-${selected}`
          }
          // For the Tab key in a dialog; the panes handle that key themselves.
          tabIndex={0}
          onScroll={measure}
          onKeyDown={onKeyDown}
        >
          <div style={{ height: total }}>
            <div
              style={{
                transform: `translateY(${topOf(from, open, VISUAL_ROW)}px)`,
              }}
            >
              {rows.slice(from, to).map((row, index) => (
                <Row
                  key={row.node.id}
                  row={row}
                  isJson={isJson}
                  needle={needle}
                  isSelected={row.node.id === selected}
                  canOpen={canOpen(row)}
                  isOpen={
                    row.node.kind === "value"
                      ? opened.has(row.node.id)
                      : row.isOpen
                  }
                  onToggle={() => {
                    list.current!.focus()
                    toggle(row)
                  }}
                  onCheck={row.node.id === selected ? actions.check : undefined}
                  onHeight={(height) => show(from + index, row.node.id, height)}
                />
              ))}
            </div>
          </div>
          {!rows.length && (
            <p className="empty">No name or value contains this text.</p>
          )}
        </div>
      </div>
      <BodyActions response={response} actions={actions}>
        {path && (
          <button
            type="button"
            className="path"
            aria-label={
              copiedPath === path ? "Copied" : `Copy the path ${path}`
            }
            title={copiedPath === path ? "Copied" : `Copy ${path}`}
            onClick={copyPath}
          >
            <code>
              <bdi>{path}</bdi>
            </code>
            {copiedPath === path ? <Check size={12} /> : <Copy size={12} />}
          </button>
        )}
        {filter === undefined ? (
          <button
            type="button"
            className="icon-button"
            data-action="response_query"
            aria-label={FILTER}
            title={actions.withKey(FILTER, "response_query")}
            onClick={() => setFilter("")}
          >
            <Funnel size={14} />
          </button>
        ) : (
          <BodyFilter
            label={FILTER}
            Icon={Funnel}
            value={filter}
            onChange={setFilter}
            onLeave={() => list.current!.focus()}
            onClose={() => {
              setFilter(undefined)
              list.current!.focus()
            }}
          >
            {needle && matchCount(matches)}
          </BodyFilter>
        )}
      </BodyActions>
    </>
  )
}

/** The buttons of a long value, while the pointer is on its row. The keys click those of the selected row. */
function ValueButtons({
  large,
  isSelected,
}: {
  large: LargeValue
  isSelected: boolean
}) {
  const actions = useContext(ValueActionsContext)
  const [last, setLast] = useCopied<"copy" | "save">()
  return VALUE_BUTTONS.map(([what, action, label, done]) => {
    const Icon = last === what ? Check : what === "copy" ? Copy : Download
    return (
      <button
        key={what}
        type="button"
        className="value-action"
        tabIndex={-1}
        data-action={isSelected ? action : undefined}
        aria-label={last === what ? done : label}
        title={last === what ? done : actions.withKey(label, action)}
        // The list keeps the focus, because its keys go on there.
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
          // The row would open.
          event.stopPropagation()
          void actions[what](large).then((isDone) => isDone && setLast(what))
        }}
      >
        <Icon size={12} />
      </button>
    )
  })
}

/** A text with what the filter found in it. */
function Found({ text, needle }: { text: string; needle: string }) {
  if (!needle) return text
  const at = text.toLowerCase().indexOf(needle)
  // What it found shows, also far into a long value.
  const shown = at > 40 ? `…${text.slice(at - 8, at + SHOWN_LENGTH)}` : text
  const literal = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  return shown
    .slice(0, SHOWN_LENGTH)
    .split(new RegExp(`(${literal})`, "gi"))
    .map((part, index) => (index % 2 ? <mark key={index}>{part}</mark> : part))
}

function Row({
  row: { node, depth, nameLength, kept, cells },
  isJson,
  needle,
  isSelected,
  canOpen,
  isOpen,
  onToggle,
  onCheck,
  onHeight,
}: {
  row: VisualRow
  isJson: boolean
  needle: string
  isSelected: boolean
  canOpen: boolean
  isOpen: boolean
  onToggle: () => void
  /** Only of the selected row, when a check can use its value. */
  onCheck?: OpenChecks
  onHeight: (height: number) => void
}) {
  const isValue = node.kind === "value"
  const value = (text: string, className?: string) => (
    <code className={className}>
      <Found
        text={needle ? text : text.slice(0, SHOWN_LENGTH)}
        needle={needle}
      />
    </code>
  )
  return (
    <div
      id={`value-${node.id}`}
      role="treeitem"
      aria-level={depth + 1}
      aria-expanded={canOpen ? isOpen : undefined}
      aria-selected={isSelected}
      style={
        {
          "--indent": `${indentOf(depth)}px`,
          "--name": `${nameLength}ch`,
        } as CSSProperties
      }
    >
      <div className="message node" onClick={onToggle}>
        <ChevronRight size={12} className="chevron" />
        <span className="name">
          <Found text={node.label} needle={needle} />
        </span>
        {cells && !isOpen ? (
          <span className="cells">
            {cells.map(({ label, value: text }, index) => (
              <span key={index}>
                <i>
                  <Found text={label} needle={needle} />
                </i>{" "}
                {value(text, valueClass(text, isJson))}
              </span>
            ))}
          </span>
        ) : (
          value(
            kept === undefined
              ? node.large
                ? spaced(node.large.placeholder)
                : visualSummary(node)
              : `[${kept} of ${node.children.length} items]`,
            node.large
              ? "large"
              : isValue
                ? valueClass(node.value, isJson)
                : "summary",
          )
        )}
        {node.large && (
          <ValueButtons large={node.large} isSelected={isSelected} />
        )}
        {onCheck && (
          <button
            type="button"
            className="value-action check-value"
            tabIndex={-1}
            data-letter="a"
            aria-label={CHECK_LABEL}
            title={`${CHECK_LABEL}  A`}
            aria-haspopup="menu"
            onMouseDown={(event) => event.preventDefault()}
            onClick={(event) => {
              // The row would open.
              event.stopPropagation()
              onCheck(event.currentTarget.getBoundingClientRect())
            }}
          >
            <ListChecks size={12} />
          </button>
        )}
      </div>
      {isValue && isOpen && (
        <RowDetails
          text={valueText(node, isJson)}
          label={node.label}
          wrap
          onHeight={onHeight}
        />
      )}
    </div>
  )
}
