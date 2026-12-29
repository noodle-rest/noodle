import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react"
import { tabThrough } from "../keyboard/navigation"
import { useExit } from "./useExit"

const EDGE = 8

/** Fields under the button that opens them, which looks like a menu. Each change applies at once. */
export function Popup({
  label,
  at,
  width,
  onClose,
  children,
}: {
  label: string
  /** The place of the button. */
  at: DOMRect
  width: number
  onClose: () => void
  children: ReactNode
}) {
  const popup = useRef<HTMLDialogElement>(null)
  useExit(popup)
  useLayoutEffect(() => {
    const before = document.activeElement as HTMLElement | null
    const element = popup.current!
    element.showModal()
    const left = Math.min(at.left, innerWidth - element.offsetWidth - EDGE)
    element.style.left = `${Math.max(EDGE, left)}px`
    element.style.top = `${at.bottom + 4}px`
    return () => queueMicrotask(() => before?.focus())
  }, [])
  // A text with variables or a path is an editor, which is there only now.
  useEffect(
    () =>
      popup.current!.querySelector<HTMLElement>("input, .cm-content")?.focus(),
    [],
  )
  return (
    <dialog
      ref={popup}
      className="menu popup"
      aria-label={label}
      style={{ width }}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // A browser closes it anyway at the second Escape.
      onClose={onClose}
      onMouseDown={(event) => {
        if (event.target !== popup.current) return
        event.preventDefault()
        onClose()
      }}
      onKeyDown={(event) => {
        if (event.key !== "Tab" || event.defaultPrevented) return
        event.preventDefault()
        tabThrough(popup.current!, event.shiftKey)
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          onClose()
        }}
      >
        {children}
      </form>
    </dialog>
  )
}
