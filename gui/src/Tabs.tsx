import type { ReactNode } from "react"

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
  return (
    <div className="tabs">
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
