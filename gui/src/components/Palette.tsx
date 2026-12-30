import { Check, Search, type LucideIcon } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import type { ActionName } from "../keyboard/keys"
import { Swatches } from "./controls"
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
  /** Before the label, in the place of the check of the item in use. */
  icon?: LucideIcon
  /** The item in use now. */
  active?: boolean
  /** Selected at first, instead of the item in use. */
  first?: boolean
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
  actions = [],
  create,
  stacked,
  onHighlight,
  onClose,
}: {
  placeholder: string
  items: PaletteItem[]
  hint?: string
  actions?: PaletteAction[]
  /** The last item, which makes something with the typed text. */
  create?: (query: string) => PaletteItem
  /** Shows the details, which are paths, below the labels. */
  stacked?: boolean
  onHighlight?: (item: PaletteItem) => void
  onClose: () => void
}) {
  const [query, setQuery] = useState("")
  const [chosen, setAt] = useState(() => {
    const first = items.findIndex((item) => item.first)
    return first < 0
      ? Math.max(
          0,
          items.slice(0, LIMIT).findIndex((item) => item.active),
        )
      : first
  })
  const dialog = useRef<HTMLDialogElement>(null)
  useExit(dialog)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const footer = useRef<HTMLDivElement>(null)
  const matches = filterItems(items, query)
  const made = query.trim() ? create?.(query.trim()) : undefined
  const shown = [...matches.slice(0, LIMIT), ...(made ? [made] : [])]
  // The items can change while the palette is open.
  const at = Math.min(chosen, Math.max(0, shown.length - 1))
  const marks = !!made || items.some((item) => item.active)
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
  /** One of the buttons below the list, or the search beyond them. */
  const focusButton = (index: number) =>
    (
      footer.current!.querySelectorAll("button")[index] ?? input.current!
    ).focus()
  /** The arrows go around, through the list and the buttons below it. */
  const move = (next: number) => {
    if (actions.length && !shown[next]) return focusButton(0)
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
            if (event.key === "Tab" && actions.length) {
              event.preventDefault()
              focusButton(event.shiftKey ? actions.length - 1 : 0)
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
                    {item.icon && <item.icon />}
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
                <span className="palette-label">
                  {item === made ? item.label : found(item.label)}
                </span>
                {item.address && <code>{found(item.address)}</code>}
                <span className="palette-detail">
                  <bdi>{found(item.detail)}</bdi>
                </span>
                {item.swatches && <Swatches colors={item.swatches} />}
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
      <div className="palette-footer" ref={footer}>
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
        {actions.map((action, index) => (
          <button
            key={action.label}
            type="button"
            data-action={action.name}
            title={action.title}
            onClick={() => run(action)}
            onKeyDown={(event) => {
              const { key, ctrlKey, metaKey, shiftKey } = event
              const step = { ArrowDown: 1, ArrowUp: -1 }[key]
              const aside = { ArrowRight: 1, ArrowLeft: -1 }[key]
              if (key === "Tab" || aside) {
                event.preventDefault()
                return focusButton(index + (aside ?? (shiftKey ? -1 : 1)))
              }
              if (step) event.preventDefault()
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
        ))}
      </div>
    </dialog>
  )
}

export const shortMethod = (method: string) =>
  ({ DELETE: "DEL", OPTIONS: "OPT" })[method] ?? method
