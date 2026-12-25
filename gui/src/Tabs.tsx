import { useEffect, useRef, type ReactNode } from "react"

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  badges = {},
}: {
  tabs: readonly T[]
  value: T
  onChange: (tab: T) => void
  badges?: Partial<Record<T, ReactNode>>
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
          onClick={() => onChange(tab)}
        >
          {tab}
          {badges[tab] !== undefined && <small>{badges[tab]}</small>}
        </button>
      ))}
    </div>
  )
}
