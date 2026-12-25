export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  badges = {},
}: {
  tabs: readonly T[]
  value: T
  onChange: (tab: T) => void
  badges?: Partial<Record<T, number>>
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
          {badges[tab] !== undefined && <sup>{badges[tab]}</sup>}
        </button>
      ))}
    </div>
  )
}
