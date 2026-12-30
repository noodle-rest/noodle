import { ChevronDown, Minus, Plus, X, type LucideIcon } from "lucide-react"
import { useId, useState, type ComponentProps, type ReactNode } from "react"
import { createPortal } from "react-dom"
import { Menu } from "./Menu"
import { addTags } from "./tags"

/** A label with its control beside it. */
export function Setting({
  label,
  help,
  warn,
  field,
  children,
}: {
  label: string
  help?: string
  warn?: boolean
  /** The part of the request that it edits, for restoring it. */
  field?: string
  children: (field: { id: string; "aria-describedby"?: string }) => ReactNode
}) {
  const id = useId()
  return (
    <div className="setting" tabIndex={-1} data-field={field}>
      <div className="what">
        <label
          id={`${id}-label`}
          htmlFor={id}
          // By hand for an editor, which is no form control.
          onClick={() => document.getElementById(id)?.focus()}
        >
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

/** A number between two buttons. The arrows go from one to the other. */
export function Stepper({
  min,
  max,
  unit,
  value,
  onChange,
  ...field
}: {
  id: string
  "aria-describedby"?: string
  min: number
  max: number
  unit: string
  value: number
  onChange: (value: number) => void
}) {
  const step = (label: string, by: number, Icon: LucideIcon) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      // A disabled button would lose the focus.
      aria-disabled={value + by < min || value + by > max}
      onClick={() => onChange(value + by)}
    >
      <Icon size={14} />
    </button>
  )
  return (
    <div className="stepper" role="group">
      {step("Smaller", -1, Minus)}
      <output {...field}>
        {value} {unit}
      </output>
      {step("Larger", 1, Plus)}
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

/** A whole number, or 0 for an empty text; a click beside it edits it too. */
export function NumberField({
  id,
  unit,
  onChange,
  ...props
}: Omit<ComponentProps<"input">, "onChange"> & {
  id: string
  unit?: string
  onChange: (value: number) => void
}) {
  return (
    <label className="field number">
      <input
        {...props}
        id={id}
        aria-labelledby={`${id}-label`}
        type="number"
        onChange={({ target }) =>
          onChange(Math.max(0, Math.floor(Number(target.value) || 0)))
        }
      />
      {unit && <span>{unit}</span>}
    </label>
  )
}

/** Some colors of a theme. */
export function Swatches({ colors }: { colors: string[] }) {
  return (
    <span className="swatches" aria-hidden>
      {colors.map((color, index) => (
        <i key={index} style={{ background: color }} />
      ))}
    </span>
  )
}

export interface Option<T extends string> {
  id: T
  label: string
  className?: string
  /** A color shown before the label. */
  dot?: string
  /** After the label. */
  badge?: ReactNode
}

export const optionsOf = <T extends string>(labels: Record<T, string>) =>
  (Object.keys(labels) as T[]).map((id) => ({ id, label: labels[id] }))

export function Select<T extends string>({
  look,
  jump,
  options,
  value,
  defaultValue = options[0]!.id,
  name,
  onChange,
  onPreview,
  up,
  ...props
}: {
  id?: string
  "aria-label"?: string
  "aria-describedby"?: string
  disabled?: boolean
  /**
   * Quiet has no outline, for toolbars and tables.
   * Badge is a tint in the color of the option, instead of its dot.
   */
  look?: "quiet" | "badge"
  /** The letter of the jump mode. */
  jump?: string
  options: Option<T>[]
  value?: T
  /** For a form, which reads the choice by `name`. */
  defaultValue?: T
  name?: string
  onChange?: (value: T) => void
  /** The option that the mouse or a key is on, and none when the list closes. */
  onPreview?: (value?: T) => void
  /** The list opens above, where there is space. */
  up?: boolean
}) {
  const [own, setOwn] = useState(defaultValue)
  const [at, setAt] = useState<DOMRect>()
  const list = useId()
  const chosen = value ?? own
  const option = options.find(({ id }) => id === chosen)
  const open = (button: HTMLButtonElement) => {
    button.focus() // Safari's engine does not focus a clicked button.
    setAt(button.getBoundingClientRect())
  }
  return (
    <>
      <button
        {...props}
        type="button"
        role="combobox"
        data-jump={jump}
        aria-haspopup="listbox"
        aria-expanded={!!at}
        aria-controls={at && list}
        className={`field pick ${look ?? ""}`}
        style={look === "badge" ? { color: option?.dot } : undefined}
        onClick={(event) => open(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return
          event.preventDefault()
          open(event.currentTarget)
        }}
      >
        {option?.dot && look !== "badge" && (
          <span className="dot" style={{ background: option.dot }} />
        )}
        <span className={`name ${option?.className ?? ""}`}>
          {option?.label ?? chosen}
        </span>
        {option?.badge}
        <ChevronDown size={14} />
      </button>
      {name && <input type="hidden" name={name} value={chosen} />}
      {at &&
        // Outside a label, which would pass the clicks on to the button.
        createPortal(
          <Menu
            id={list}
            label={props["aria-label"]}
            x={at.left}
            y={at.bottom + 4}
            above={at.top - 4}
            up={up}
            minWidth={at.width}
            items={options.map(({ id, label, className, dot, badge }) => ({
              label,
              className,
              dot,
              badge,
              onFocus: () => onPreview?.(id),
              chosen: id === chosen,
              run: () => {
                setOwn(id)
                onChange?.(id)
              },
            }))}
            onClose={() => {
              setAt(undefined)
              onPreview?.()
            }}
          />,
          document.body,
        )}
    </>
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
  options: { id: T; label: ReactNode }[]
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
            onChange={({ target }) => {
              target.focus() // Safari's engine does not focus a clicked one.
              onChange(option.id)
            }}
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
            type="button"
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
