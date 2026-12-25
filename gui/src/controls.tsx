import { ChevronDown, X } from "lucide-react"
import { useId, useState, type ComponentProps, type ReactNode } from "react"
import { addTags } from "./tags"

/** A label with its control: beside it, or under it when `wide`. */
export function Setting({
  label,
  help,
  warn,
  wide,
  off,
  children,
}: {
  label: string
  help?: string
  warn?: boolean
  wide?: boolean
  off?: boolean
  children: (field: { id: string; "aria-describedby"?: string }) => ReactNode
}) {
  const id = useId()
  return (
    <div className={`setting${wide ? " wide" : ""}${off ? " off" : ""}`}>
      <div className="what">
        <label id={`${id}-label`} htmlFor={id}>
          {label}
        </label>
        {help && (
          <small id={`${id}-help`} className={warn ? "warn" : undefined}>
            {help}
          </small>
        )}
      </div>
      {children({ id, "aria-describedby": help && `${id}-help` })}
    </div>
  )
}

export function Switch({
  onChange,
  ...props
}: Omit<ComponentProps<"input">, "onChange"> & {
  onChange: (on: boolean) => void
}) {
  return (
    <input
      {...props}
      type="checkbox"
      role="switch"
      className="switch"
      onChange={(event) => onChange(event.target.checked)}
    />
  )
}

export function Select({
  quiet,
  ...props
}: ComponentProps<"select"> & {
  /** Without an outline, for toolbars and tables. */
  quiet?: boolean
}) {
  return (
    <span className={quiet ? "pick quiet" : "pick"}>
      <select {...props} className="field" />
      <ChevronDown size={14} />
    </span>
  )
}

/** Two or three options, all in view. It takes its name from its Setting. */
export function Choice<T extends string>({
  id,
  options,
  value,
  onChange,
  ...props
}: {
  id: string
  "aria-describedby"?: string
  options: { id: T; label: string }[]
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div
      {...props}
      id={id}
      className="choice"
      role="radiogroup"
      aria-labelledby={`${id}-label`}
    >
      {options.map((option) => (
        <label key={option.id}>
          <input
            type="radio"
            name={id}
            checked={option.id === value}
            onChange={() => onChange(option.id)}
          />
          <span className="name">{option.label}</span>
        </label>
      ))}
    </div>
  )
}

export function TagsField({
  id,
  tags,
  onChange,
}: {
  id: string
  tags: string[]
  onChange: (tags: string[]) => void
}) {
  // The typed text already counts as a tag, so that saving never misses it.
  const [typing, setTyping] = useState<{ tags: string[]; text: string }>()
  const shown = typing?.tags ?? tags
  const text = typing?.text ?? ""
  const change = (next: string[], text: string) => {
    setTyping(text && !text.includes(",") ? { tags: next, text } : undefined)
    onChange(addTags(next, text))
  }
  return (
    <div className="field tags">
      {shown.map((tag) => (
        <span className="tag" key={tag}>
          <span className="name">{tag}</span>
          <button
            aria-label={`Remove ${tag}`}
            onClick={() =>
              change(
                shown.filter((other) => other !== tag),
                text,
              )
            }
          >
            <X size={12} />
          </button>
        </span>
      ))}
      <input
        id={id}
        placeholder="Add tag"
        value={text}
        onChange={(event) => change(shown, event.target.value)}
        onBlur={() => setTyping(undefined)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing)
            setTyping(undefined)
          else if (event.key === "Backspace" && !text && shown.length)
            change(shown.slice(0, -1), "")
        }}
      />
    </div>
  )
}
