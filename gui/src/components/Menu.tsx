import { Check, type LucideIcon } from "lucide-react"
import { useLayoutEffect, useRef, type ReactNode } from "react"
import { flushSync } from "react-dom"
import { menuTarget } from "../keyboard/menuKeys"
import { tabThrough } from "../keyboard/navigation"
import { useExit } from "./useExit"

export interface MenuItem {
  label: string
  className?: string
  /** A color shown before the label. */
  dot?: string
  icon?: LucideIcon
  shortcut?: string
  /** After the label. */
  badge?: ReactNode
  off?: boolean
  /** Parts it from the items below. */
  line?: boolean
  /** Set on every item of a list to choose from. */
  chosen?: boolean
  /** The mouse or a key is on it. */
  onFocus?: () => void
  run: () => void
}

const EDGE = 8

/** A right-click menu, or the list of a Select. A modal dialog, because releasing the right button closes a popover on macOS. */
export function Menu({
  id,
  label,
  x,
  y,
  above,
  up,
  minWidth = 0,
  header,
  items,
  onClose,
}: {
  id?: string
  label?: string
  x: number
  y: number
  /** Where the menu ends instead when it does not fit below. */
  above?: number
  /** Above is the first choice. */
  up?: boolean
  /** Of the button that opens it, which can be small. */
  minWidth?: number
  /** What the items work on. The first one is then selected. */
  header?: string
  items: MenuItem[]
  onClose: () => void
}) {
  const menu = useRef<HTMLDialogElement>(null)
  useExit(menu)
  const isList = items.some((item) => item.chosen !== undefined)

  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const element = menu.current!
    element.showModal()
    const { offsetWidth, offsetHeight, style } = element
    const flip =
      above !== undefined &&
      (y + offsetHeight > innerHeight - EDGE ||
        (up && above - offsetHeight >= EDGE))
    const top = flip ? above - offsetHeight : y
    if (flip) style.transformOrigin = "bottom left"
    style.left = `${Math.max(EDGE, Math.min(x, innerWidth - offsetWidth - EDGE))}px`
    style.top = `${Math.max(EDGE, Math.min(top, innerHeight - offsetHeight - EDGE))}px`
    const chosen = element.querySelector<HTMLElement>('[aria-selected="true"]')
    const first = header ? element.querySelector("button") : null
    ;(chosen ?? first ?? element).focus() // Else the first item would look chosen.
    // The page takes the focus again only after the menu is gone.
    return () =>
      queueMicrotask(() => {
        // Unless the chosen item moved it.
        if (document.activeElement === document.body) before?.focus()
      })
  }, [])

  return (
    <dialog
      ref={menu}
      id={id}
      className="menu"
      role={isList ? "listbox" : "menu"}
      aria-label={label}
      tabIndex={-1}
      style={{ minWidth: Math.max(170, minWidth) }}
      onClose={onClose}
      onMouseDown={(event) => {
        if (event.target !== menu.current) return
        event.preventDefault()
        onClose()
      }}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.metaKey || event.ctrlKey || event.altKey) return
        // By hand: the browser may also close the dialog under this one.
        if (event.key === "Escape") {
          event.preventDefault()
          return onClose()
        }
        if (event.key === "Tab") {
          event.preventDefault()
          const { key, shiftKey } = event
          flushSync(onClose)
          // The key goes on from where the menu opened, which has the focus then.
          return queueMicrotask(() => {
            const from = document.activeElement as HTMLElement
            // The app moves the focus only outside dialogs.
            const dialog = from.closest("dialog")
            if (dialog) return tabThrough(dialog, shiftKey)
            from.dispatchEvent(
              new KeyboardEvent("keydown", { key, shiftKey, bubbles: true }),
            )
          })
        }
        const buttons = [
          ...menu.current!.querySelectorAll<HTMLElement>("button:enabled"),
        ]
        const next = menuTarget(
          buttons.map((button) => button.textContent),
          buttons.indexOf(document.activeElement as HTMLElement),
          event.key,
        )
        if (next < 0) return
        event.preventDefault()
        buttons[next]?.focus()
      }}
    >
      <div>
        {header && <header title={header}>{header}</header>}
        {items.map(({ icon: Icon, ...item }) => (
          <button
            key={item.label}
            type="button"
            role={isList ? "option" : "menuitem"}
            className={item.line ? "line" : undefined}
            aria-selected={item.chosen}
            disabled={item.off}
            onFocus={item.onFocus}
            onPointerMove={(event) => {
              // A key can scroll a row under a pointer that did not move.
              if (event.movementX || event.movementY)
                event.currentTarget.focus({ preventScroll: true })
            }}
            onClick={() => {
              onClose()
              item.run()
            }}
          >
            {isList && (
              <span className="mark">{item.chosen && <Check size={14} />}</span>
            )}
            {item.dot && (
              <span className="dot" style={{ background: item.dot }} />
            )}
            {Icon && <Icon size={14} />}
            <span
              className={item.className ? `name ${item.className}` : "name"}
            >
              {item.label}
            </span>
            {item.badge}
            {item.shortcut && <kbd>{item.shortcut}</kbd>}
          </button>
        ))}
      </div>
    </dialog>
  )
}
