import { X, type LucideIcon } from "lucide-react"
import type { ReactNode } from "react"

export const matchCount = (count: number) =>
  `${count.toLocaleString("en-US")} match${count === 1 ? "" : "es"}`

/** The open filter of a body, among its buttons. */
export function BodyFilter({
  label,
  placeholder = label,
  Icon,
  value,
  onChange,
  onLeave,
  onClose,
  children,
}: {
  label: string
  placeholder?: string
  Icon: LucideIcon
  value: string
  onChange: (value: string) => void
  /** Goes to what the filter shows. */
  onLeave: () => void
  onClose: () => void
  /** What it found. */
  children?: ReactNode
}) {
  return (
    <div className="filter">
      <Icon size={12} />
      <input
        data-action="response_query"
        aria-label={label}
        placeholder={placeholder}
        autoFocus
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (!/^(Escape|Enter|ArrowDown)$/.test(event.key)) return
          // In a dialog, the first two would close it.
          event.preventDefault()
          if (event.key === "Escape") onClose()
          else onLeave()
        }}
      />
      <span aria-live="polite">{children}</span>
      <button
        type="button"
        className="icon-button"
        aria-label="Close filter"
        title="Close filter  Esc"
        onClick={onClose}
      >
        <X size={12} />
      </button>
    </div>
  )
}
