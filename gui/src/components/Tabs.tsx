import { useEffect, useRef, type ReactNode } from "react"
import { flushSync } from "react-dom"
import { enterPane, type Pane } from "../keyboard/navigation"

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  badges = {},
  jumps,
}: {
  tabs: readonly T[]
  value: T
  onChange: (tab: T) => void
  badges?: Partial<Record<T, ReactNode>>
  /** The letters of the jump mode, for the tabs of a pane. */
  jumps?: Record<T, string>
}) {
  const list = useRef<HTMLDivElement>(null)
  // The tabs scroll when the pane is narrow.
  useEffect(() => {
    void list
      .current!.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [value])
  return (
    <div className="tabs" ref={list}>
      {tabs.map((tab) => (
        <button
          key={tab}
          // In the form of a dialog, it would submit.
          type="button"
          aria-pressed={tab === value}
          data-jump={jumps?.[tab]}
          onClick={({ currentTarget }) => {
            flushSync(() => onChange(tab))
            // Its first row is selected, for the arrows. A dialog can be inside a pane.
            const { pane } = currentTarget.closest<HTMLElement>(
              "[data-pane], dialog",
            )!.dataset
            if (pane) enterPane(pane as Pane)
          }}
        >
          {tab}
          {!!badges[tab] && <small>{badges[tab]}</small>}
        </button>
      ))}
    </div>
  )
}
