import { useEffect, useRef, useState } from "react"
import type { TreeItem } from "../backend/noodle"
import { dropMark, dropTarget, type Target } from "./tree"

export interface TreeDrag {
  /** The place of what is dragged, and its name. */
  from: string
  name: string
  mark?: ReturnType<typeof dropMark>
}

/** So far the pointer moves before a click becomes a drag. */
const THRESHOLD = 4
/** Over a closed folder for this long, it opens. */
const OPEN_AFTER = 600
/** Near the edges of the list, it scrolls. */
const EDGE = 28
const SCROLL_STEP = 7

/**
 * Drags the rows of the tree with the pointer. The drag and drop of the browser
 * does not work in the window, which takes it for files.
 */
export function useTreeDrag(tree: {
  items: TreeItem[]
  expanded: ReadonlySet<string>
  onToggle: (path: string) => void
  onMove: (from: string, target: Target) => void
}) {
  const [drag, setDrag] = useState<TreeDrag | null>(null)
  const label = useRef<HTMLDivElement>(null)
  const latest = useRef(tree)
  latest.current = tree
  const stop = useRef(() => {})
  useEffect(() => () => stop.current(), [])

  function onPointerDown(event: React.PointerEvent<HTMLElement>) {
    const row = (event.target as Element).closest<HTMLElement>("[data-place]")
    // Ctrl opens the menu on a Mac, and a finger scrolls.
    if (!row || event.button || event.ctrlKey || event.pointerType === "touch")
      return
    stop.current()
    const list = event.currentTarget
    const { pointerId, clientX: startX, clientY: startY } = event
    const from = row.dataset.place!
    const name = row.querySelector(".name")!.textContent!
    let x = startX
    let y = startY
    let frame = 0
    let target: Target | null = null
    let hovered = { place: "", since: 0 }
    const listeners = new AbortController()
    const { signal } = listeners

    const finish = (drop: boolean) => {
      listeners.abort()
      stop.current = () => {}
      if (!frame) return
      cancelAnimationFrame(frame)
      setDrag(null)
      // The end of a drag is no click on the row.
      const noClick = new AbortController()
      window.addEventListener("click", (event) => event.stopPropagation(), {
        capture: true,
        signal: noClick.signal,
      })
      setTimeout(() => noClick.abort())
      if (drop && target) latest.current.onMove(from, target)
    }
    stop.current = () => finish(false)

    const findTarget = (now: number) => {
      const { items, expanded, onToggle } = latest.current
      const over = document.elementFromPoint(x, y)
      if (!over || !list.contains(over)) return null
      const row = over.closest<HTMLElement>("[data-place]")
      if (!row) {
        const last = [...list.querySelectorAll("[data-place]")].at(-1)!
        return y > last.getBoundingClientRect().bottom
          ? dropTarget(items, from)
          : null
      }
      const place = row.dataset.place!
      const { top, height } = row.getBoundingClientRect()
      const isOpen = expanded.has(place.slice(0, -1))
      const target = dropTarget(items, from, {
        place,
        at: (y - top) / height,
        expanded: isOpen,
      })
      if (hovered.place !== place) hovered = { place, since: now }
      else if (
        place.endsWith("/") &&
        !isOpen &&
        // A folder does not open into itself.
        !(from.endsWith("/") && place.startsWith(from)) &&
        now - hovered.since > OPEN_AFTER
      ) {
        hovered.since = Infinity
        onToggle(place.slice(0, -1))
      }
      return target
    }
    // Each frame, because the list also scrolls and opens under a still pointer.
    const step = (now: number) => {
      frame = requestAnimationFrame(step)
      const { top, bottom } = list.getBoundingClientRect()
      if (y < top + EDGE) list.scrollTop -= SCROLL_STEP
      else if (y > bottom - EDGE) list.scrollTop += SCROLL_STEP
      target = findTarget(now)
      const mark = target
        ? dropMark(latest.current.items, from, target)
        : undefined
      setDrag((drag) =>
        drag?.mark?.place === mark?.place && drag?.mark?.side === mark?.side
          ? drag
          : { from, name, mark },
      )
      if (label.current)
        label.current.style.translate = `${x + 12}px ${y + 10}px`
    }

    window.addEventListener(
      "pointermove",
      (event) => {
        if (event.pointerId !== pointerId) return
        x = event.clientX
        y = event.clientY
        if (frame || Math.hypot(x - startX, y - startY) < THRESHOLD) return
        // Also outside of the window.
        list.setPointerCapture(pointerId)
        setDrag({ from, name })
        frame = requestAnimationFrame(step)
      },
      { signal },
    )
    window.addEventListener(
      "pointerup",
      (event) => {
        x = event.clientX
        y = event.clientY
        // Where it ends, not where the last frame saw it.
        if (frame) target = findTarget(performance.now())
        finish(true)
      },
      { signal },
    )
    window.addEventListener("pointercancel", () => finish(false), { signal })
    window.addEventListener("blur", () => finish(false), { signal })
    window.addEventListener(
      "keydown",
      (event) => {
        if (!frame) return
        event.preventDefault()
        event.stopPropagation()
        if (event.key === "Escape") finish(false)
      },
      { capture: true, signal },
    )
  }

  return { drag, label, onPointerDown }
}
