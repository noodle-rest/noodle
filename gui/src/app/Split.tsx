import { useLayoutEffect, useRef, useState } from "react"
import type { Pane } from "../keyboard/navigation"

/** The side of a divider whose pane is hidden. */
type Side = "start" | "end" | null

/** Dragged well past its limit, it hides the pane there, and dragged back shows it. */
export function Divider({
  label,
  vertical,
  value,
  min,
  max,
  hideAbove = Infinity,
  step,
  hidden,
  onHide,
  onChange,
  onReset,
  valueAt,
}: {
  label: string
  vertical: boolean
  value: number
  min: number
  max: number
  /** Where the pane at the end hides, if it can. */
  hideAbove?: number
  step: number
  hidden: Side
  onHide: (side: Side) => void
  onChange: (value: number) => void
  onReset: () => void
  valueAt: (event: React.PointerEvent) => number
}) {
  const move = (next: number) => onChange(Math.min(max, Math.max(min, next)))
  const start = useRef(value)
  /** The size before the drag that hid the pane, which comes back with it. */
  const before = useRef<number>(undefined)
  useLayoutEffect(() => {
    if (hidden || before.current === undefined) return
    onChange(before.current)
    before.current = undefined
  }, [hidden])
  return (
    <div
      className={vertical ? "divider vertical" : "divider"}
      role="separator"
      aria-label={label}
      aria-orientation={vertical ? "vertical" : "horizontal"}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onDoubleClick={onReset}
      onKeyDown={({ key }) => {
        if (key === "ArrowUp" || key === "ArrowLeft") move(value - step)
        if (key === "ArrowDown" || key === "ArrowRight") move(value + step)
      }}
      // Else the drag selects the texts that it passes, also with `user-select: none`.
      onMouseDown={(event) => event.preventDefault()}
      onPointerDown={(event) => {
        start.current = value
        event.currentTarget.focus() // For the arrows.
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
        const next = valueAt(event)
        const side = next < min / 2 ? "start" : next > hideAbove ? "end" : null
        before.current = side ? start.current : undefined
        if (side !== hidden) onHide(side)
        if (!side) move(next)
      }}
    />
  )
}

export function Split({
  layout,
  full,
  onFull,
  children: [first, second],
}: {
  layout: "stacked" | "side-by-side"
  full: Pane | null
  onFull: (pane: Pane | null) => void
  children: [React.ReactNode, React.ReactNode]
}) {
  const [share, setShare] = useState(50)
  const box = useRef<HTMLDivElement>(null)
  return (
    <div
      className={`split ${layout} ${full ? `only-${full}` : ""}`}
      ref={box}
      style={{ "--share": `${share}%` } as React.CSSProperties}
    >
      {first}
      <Divider
        label="Resize request and response"
        vertical={layout === "side-by-side"}
        value={share}
        min={20}
        max={80}
        hideAbove={90}
        step={5}
        hidden={full && (full === "response" ? "start" : "end")}
        onHide={(side) =>
          onFull(side && (side === "start" ? "response" : "request"))
        }
        onChange={setShare}
        onReset={() => setShare(50)}
        valueAt={({ clientX, clientY }) => {
          const area = box.current!.getBoundingClientRect()
          return layout === "stacked"
            ? ((clientY - area.top) / area.height) * 100
            : ((clientX - area.left) / area.width) * 100
        }}
      />
      {second}
    </div>
  )
}
