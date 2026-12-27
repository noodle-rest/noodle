import { useLayoutEffect, useRef, useState } from "react"
import { ROW, rowAt, topOf, type OpenRows } from "./stream"

/** Rows outside the view that are ready, so that scrolling shows no gaps. */
const SPARE = 10
/** --body-controls in panes.css. */
export const BODY_CONTROLS = 62

/** Which rows of a long list are in view; only those are on the page. */
export function useRowsInView(count: number, open: OpenRows, size = ROW) {
  const list = useRef<HTMLDivElement>(null)
  const [view, setView] = useState({ top: 0, height: 0, width: 0 })
  const measure = () => {
    const { scrollTop: top, clientHeight, clientWidth } = list.current!
    setView((before) =>
      before.top === top &&
      before.height === clientHeight &&
      before.width === clientWidth
        ? before
        : { top, height: clientHeight, width: clientWidth },
    )
  }
  useLayoutEffect(() => {
    const observer = new ResizeObserver(measure)
    observer.observe(list.current!)
    return () => observer.disconnect()
  }, [])
  /** Scrolls to a row, with what it shows, above the buttons. */
  const reveal = (row: number, height = 0) => {
    const top = topOf(row, open, size)
    const { scrollTop, clientHeight } = list.current!
    const lowest = top + size + height + BODY_CONTROLS - clientHeight
    if (top < scrollTop) list.current!.scrollTo(0, top)
    else if (lowest > scrollTop)
      list.current!.scrollTo(0, Math.min(top, lowest))
  }
  const page = Math.max(1, Math.floor(view.height / size) - 2)
  return {
    list,
    view,
    measure,
    reveal,
    total: topOf(count, open, size),
    from: Math.max(0, rowAt(view.top, open, size) - SPARE),
    to: Math.min(count, rowAt(view.top + view.height, open, size) + SPARE),
    /** How many rows a key moves the selection. */
    steps: {
      ArrowUp: -1,
      ArrowDown: 1,
      PageUp: -page,
      PageDown: page,
      Home: -count,
      End: count,
    } as Record<string, number>,
  }
}
