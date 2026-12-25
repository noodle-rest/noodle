import { useEffect, useRef, type ReactNode } from "react"
import { flushSync } from "react-dom"
import { enterPane, type Pane } from "./navigation"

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
  /** The letters of the jump mode. */
  jumps: Record<T, string>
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
          aria-pressed={tab === value}
          data-jump={jumps[tab]}
          onClick={({ currentTarget }) => {
            flushSync(() => onChange(tab))
            // Its first row is selected, for the arrows.
            enterPane(
              currentTarget.closest<HTMLElement>("[data-pane]")!.dataset
                .pane as Pane,
            )
          }}
        >
          {tab}
          {badges[tab] !== undefined && <small>{badges[tab]}</small>}
        </button>
      ))}
    </div>
  )
}
