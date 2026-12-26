import { useRef, useState } from "react"
import type { Pane } from "../keyboard/navigation"

export function Divider({
  label,
  vertical,
  value,
  min,
  max,
  step,
  onChange,
  onReset,
  valueAt,
}: {
  label: string
  vertical: boolean
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  onReset: () => void
  valueAt: (event: React.PointerEvent) => number
}) {
  const move = (next: number) => onChange(Math.min(max, Math.max(min, next)))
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
      onPointerDown={(event) =>
        event.currentTarget.setPointerCapture(event.pointerId)
      }
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          move(valueAt(event))
      }}
    />
  )
}

export function Split({
  layout,
  full,
  children: [first, second],
}: {
  layout: "stacked" | "side-by-side"
  full: Pane | null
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
        step={5}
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
