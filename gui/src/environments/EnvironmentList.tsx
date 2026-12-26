import { Plus } from "lucide-react"
import { colorOf } from "./colors"
import type { Environments } from "./useEnvironments"

export function EnvironmentList({
  environments,
  list,
  onSelect,
  onMenu,
  onNew,
}: {
  environments: Environments
  list: { name: string; color?: string }[]
  /** Opens another environment, with its actions if there is a place for them. */
  onSelect: (name: string, menuAt?: { x: number; y: number }) => void
  onMenu: (at: { x: number; y: number }) => void
  onNew: () => void
}) {
  const { name: open, current, isDirty } = environments
  return (
    <ul style={{ "--depth": 0 } as React.CSSProperties}>
      {list.map(({ name, color }) => (
        <li key={name}>
          <button
            className="row"
            aria-current={name === open}
            onClick={() => (name !== open || !current) && onSelect(name)}
            onContextMenu={(event) => {
              event.preventDefault()
              const at = { x: event.clientX, y: event.clientY }
              // The actions work on the open environment.
              if (name === open) onMenu(at)
              else onSelect(name, at)
            }}
          >
            <span
              className="dot color"
              style={{
                background: colorOf(
                  name === open && current ? current.draft.color : color,
                ),
              }}
            />
            <span className="name">{name}</span>
            {isDirty(name) && (
              <span
                className="dot"
                role="img"
                aria-label="Unsaved changes"
                title="Unsaved changes"
              />
            )}
          </button>
        </li>
      ))}
      <li>
        <button className="row" onClick={onNew}>
          <Plus size={14} />
          <span className="name">New environment</span>
        </button>
      </li>
    </ul>
  )
}
