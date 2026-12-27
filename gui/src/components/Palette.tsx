import { Check, Search } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import type { ActionName } from "../keyboard/keys"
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
  shortcut?: string
  method?: string
  /** A color shown before the label. */
  dot?: string
  swatches?: string[]
  /** The item in use now. */
  active?: boolean
  run: () => void
}

/** What a picker can do besides choosing, as a button below its list. */
export interface PaletteAction {
  label: string
  title?: string
  /** Its key, which works because of the name. */
  shortcut?: string
  name?: ActionName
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
  action,
  stacked,
  onHighlight,
  onClose,
}: {
  placeholder: string
  items: PaletteItem[]
  hint?: string
  action?: PaletteAction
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
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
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
  const run = (chosen: PaletteItem | PaletteAction) => {
    // First, so that a command can open the next palette or move the focus.
    flushSync(onClose)
    chosen.run()
  }
  /** The arrows go around, through the list and the button below it. */
  const move = (next: number) => {
    if (action && !shown[next]) return button.current!.focus()
    if (shown.length) highlight((next + shown.length) % shown.length)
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
          ref={input}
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
            if (step) {
              event.preventDefault()
              move(at + step)
            }
            // By hand: a Mac can be set to skip buttons.
            if (event.key === "Tab" && action) {
              event.preventDefault()
              button.current!.focus()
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
        {action && (
          <button
            type="button"
            ref={button}
            data-action={action.name}
            title={action.title}
            onClick={() => run(action)}
            onKeyDown={(event) => {
              const { key, ctrlKey, metaKey } = event
              const step = { ArrowDown: 1, ArrowUp: -1 }[key]
              if (step || key === "Tab") event.preventDefault()
              // More text belongs to the search.
              else if (!/^[^ ]$/u.test(key) || ctrlKey || metaKey) return
              input.current!.focus()
              if (step && shown.length)
                highlight(step > 0 ? 0 : shown.length - 1)
            }}
          >
            {action.shortcut && <kbd>{action.shortcut}</kbd>}
            {action.label}
          </button>
        )}
      </div>
    </dialog>
  )
}

export const shortMethod = (method: string) =>
  ({ DELETE: "DEL", OPTIONS: "OPT" })[method] ?? method
