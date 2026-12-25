import { useLayoutEffect, useRef } from "react"

export interface MenuItem {
  label: string
  off?: boolean
  run: () => void
}

const EDGE = 8

/** A right-click menu. A modal dialog, because releasing the right button closes a popover on macOS. */
export function Menu({
  label,
  x,
  y,
  items,
  onClose,
}: {
  label: string
  x: number
  y: number
  items: MenuItem[]
  onClose: () => void
}) {
  const menu = useRef<HTMLDialogElement>(null)

  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const element = menu.current!
    element.showModal()
    element.focus() // Not the first item, which would look chosen.
    const { offsetWidth, offsetHeight, style } = element
    style.left = `${Math.max(EDGE, Math.min(x, innerWidth - offsetWidth - EDGE))}px`
    style.top = `${Math.max(EDGE, Math.min(y, innerHeight - offsetHeight - EDGE))}px`
    return () => before?.focus()
  }, [])

  return (
    <dialog
      ref={menu}
      className="menu"
      role="menu"
      aria-label={label}
      tabIndex={-1}
      onClose={onClose}
      onPointerDown={(event) => event.target === menu.current && onClose()}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        const down = event.key === "ArrowDown"
        if (!down && event.key !== "ArrowUp") return
        event.preventDefault()
        const buttons = [
          ...menu.current!.querySelectorAll<HTMLElement>("button:enabled"),
        ]
        const at = buttons.indexOf(document.activeElement as HTMLElement)
        buttons
          .at(down ? (at + 1) % buttons.length : at <= 0 ? -1 : at - 1)
          ?.focus()
      }}
    >
      {items.map(({ label, off, run }) => (
        <button
          key={label}
          role="menuitem"
          disabled={off}
          onClick={() => {
            onClose()
            run()
          }}
        >
          {label}
        </button>
      ))}
    </dialog>
  )
}
