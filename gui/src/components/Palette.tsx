import { Check, Search } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { filterItems, matchParts } from "./filterItems"
import { useExit } from "./useExit"

export interface PaletteItem {
  label: string
  /** An address after the label. */
  address?: string
  detail?: string
  /** Text that also finds the item but is not shown. */
  keywords?: string
  /** Starts a group with this title. */
  group?: string
  /** Starts after a line. */
  apart?: boolean
  shortcut?: string
  method?: string
  /** A color shown before the label. */
  dot?: string
  swatches?: string[]
  /** The item in use now. */
  active?: boolean
  run: () => void
}

// shortcut: lists at most this many rows; use a virtual list when people need to
// scroll through more instead of typing.
const LIMIT = 200

/** Every picker: commands, requests, collections, environments, and themes. */
export function Palette({
  placeholder,
  items,
  hint,
  stacked,
  onHighlight,
  onClose,
}: {
  placeholder: string
  items: PaletteItem[]
  hint?: string
  /** Shows the details, which are paths, below the labels. */
  stacked?: boolean
  onHighlight?: (item: PaletteItem) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState("")
  const [chosen, setAt] = useState(() =>
    Math.max(
      0,
      items.slice(0, LIMIT).findIndex((item) => item.active),
    ),
  )
  const dialog = useRef<HTMLDialogElement>(null)
  useExit(dialog)
  const list = useRef<HTMLDivElement>(null)
  const matches = filterItems(items, query)
  const shown = matches.slice(0, LIMIT)
  // The items can change while the palette is open.
  const at = Math.min(chosen, Math.max(0, shown.length - 1))
  const marks = items.some((item) => item.active)
  const found = (text = "") =>
    matchParts(text, query).map((part, index) =>
      index % 2 ? <mark key={index}>{part}</mark> : part,
    )

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    dialog.current!.showModal()
    return () => before?.focus()
  }, [])
  useEffect(() => {
    list.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" })
  }, [at, query])

  const highlight = (index: number) => {
    if (index === at || !shown[index]) return
    setAt(index)
    onHighlight?.(shown[index])
  }
  const run = (item: PaletteItem) => {
    // First, so that a command can open the next palette or move the focus.
    flushSync(onClose)
    item.run()
  }

  return (
    <dialog
      ref={dialog}
      // What a picker previews keeps its real colors behind it.
      className={onHighlight ? "palette previews" : "palette"}
      aria-label={placeholder}
      // By hand: the browser would hide it at once.
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClose={onClose}
      onClick={(event) => event.target === dialog.current && onClose()}
    >
      <div className="palette-field">
        <Search />
        <input
          role="combobox"
          aria-expanded
          aria-controls="palette-list"
          aria-activedescendant={shown[at] && `palette-${at}`}
          aria-label={placeholder}
          placeholder={placeholder}
          spellCheck={false}
          autoComplete="off"
          autoFocus
          value={query}
          onChange={(event) => {
            const next = event.target.value
            setQuery(next)
            setAt(0)
            const [first] = filterItems(items, next)
            if (first) onHighlight?.(first)
          }}
          onKeyDown={(event) => {
            const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
            if (step && shown.length) {
              event.preventDefault()
              highlight((at + step + shown.length) % shown.length)
            }
            if (event.key !== "Enter" || event.nativeEvent.isComposing) return
            event.preventDefault()
            if (shown[at]) run(shown[at])
          }}
        />
        <kbd>esc</kbd>
      </div>
      <div
        className="palette-list"
        id="palette-list"
        role="listbox"
        aria-label={placeholder}
        ref={list}
      >
        {shown.map((item, index) => {
          return (
            <div key={index} role="presentation">
              {item.apart && !query.trim() && <hr />}
              {item.group && !query.trim() && (
                <div className="palette-group" role="presentation">
                  {item.group}
                </div>
              )}
              <div
                className={`palette-row ${stacked ? "stacked" : ""}`}
                id={`palette-${index}`}
                role="option"
                aria-selected={index === at}
                // Not mouseenter: rows that open or scroll under the pointer stay as they are.
                onMouseMove={() => highlight(index)}
                onClick={() => run(item)}
              >
                {marks && (
                  <span className="palette-mark">
                    {item.active && <Check role="img" aria-label="Current" />}
                  </span>
                )}
                {item.dot && (
                  <span className="dot" style={{ background: item.dot }} />
                )}
                {item.method && (
                  <span className={`method ${item.method}`}>
                    {shortMethod(item.method)}
                  </span>
                )}
                <span className="palette-label">{found(item.label)}</span>
                {item.address && <code>{found(item.address)}</code>}
                <span className="palette-detail">
                  <bdi>{found(item.detail)}</bdi>
                </span>
                {item.swatches && (
                  <span className="swatches" aria-hidden>
                    {item.swatches.map((color, i) => (
                      <i key={i} style={{ background: color }} />
                    ))}
                  </span>
                )}
                {item.shortcut && <kbd>{item.shortcut}</kbd>}
              </div>
            </div>
          )
        })}
        {!shown.length && (
          <p className="hint">
            {query.trim()
              ? `Nothing matches “${query.trim()}”.`
              : "Nothing here yet."}
          </p>
        )}
      </div>
      <div className="palette-footer">
        <span>
          <kbd>↑↓</kbd> move
        </span>
        <span>
          <kbd>↵</kbd> choose
        </span>
        <span>
          {matches.length > LIMIT
            ? `First ${LIMIT} of ${matches.length}. Type to narrow the list.`
            : hint}
        </span>
      </div>
    </dialog>
  )
}

export const shortMethod = (method: string) =>
  ({ DELETE: "DEL", OPTIONS: "OPT" })[method] ?? method
