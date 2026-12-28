import type { ComponentProps, ReactNode } from "react"
import { Setting } from "../components/controls"
import { PathInput } from "../editor/PathInput"
import type { Field } from "./useSettings"

/** The part of the window that shows a page. */
export function SettingsPane({
  label,
  onBlur,
  children,
}: {
  label: string
  onBlur?: () => void
  children: ReactNode
}) {
  return (
    <section
      className="pane"
      data-pane="request"
      aria-label={label}
      tabIndex={-1}
      onBlur={onBlur}
    >
      {children}
    </section>
  )
}

/** A text that saves when it loses the focus. What noodle refuses stays, with the reason. */
export function TextSetting({
  label,
  help,
  field,
  remove,
  ...input
}: {
  label: string
  help?: string
  field: Field
  /** A button after the text. */
  remove?: ReactNode
} & Omit<ComponentProps<"input">, "onChange">) {
  return (
    <Setting label={label} help={field.error ?? help} warn={!!field.error}>
      {(props) => (
        <div className="field">
          <input
            {...input}
            {...props}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={!!field.error}
            value={field.value}
            onChange={({ target }) => field.change(target.value)}
            onBlur={field.onBlur}
          />
          {remove}
        </div>
      )}
    </Setting>
  )
}

/** The same for the path of a file or folder. */
export function PathSetting({
  label,
  help,
  field,
  placeholder,
  kind = "file",
}: {
  label: string
  help?: string
  field: Field
  placeholder: string
  kind?: "file" | "folder"
}) {
  return (
    <Setting label={label} help={field.error ?? help} warn={!!field.error}>
      {(props) => (
        <div className="field" onBlur={field.onBlur}>
          <PathInput
            {...props}
            setting={kind}
            label={label}
            placeholder={placeholder}
            value={field.value}
            onChange={field.change}
          />
        </div>
      )}
    </Setting>
  )
}
