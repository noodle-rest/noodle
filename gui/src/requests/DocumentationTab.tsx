import {
  Bold,
  Code,
  Heading,
  Italic,
  Link,
  List,
  ListOrdered,
  ListTodo,
  Strikethrough,
  TextQuote,
  type LucideIcon,
} from "lucide-react"
import { CodeEditor, formatMarkdown } from "../editor/CodeEditor"
import type { Format } from "../editor/markdownFormats"
import { FORMAT_KEYS, keyLabel } from "../keyboard/keys"

/** Also in the command palette, for the keyboard. */
export const FORMAT_BUTTONS: [Format, string, LucideIcon][] = [
  ["heading", "Heading", Heading],
  ["bold", "Bold", Bold],
  ["italic", "Italic", Italic],
  ["strike", "Strikethrough", Strikethrough],
  ["code", "Code", Code],
  ["link", "Link", Link],
  ["bullets", "Bulleted list", List],
  ["numbers", "Numbered list", ListOrdered],
  ["tasks", "Task list", ListTodo],
  ["quote", "Quote", TextQuote],
]
const KEYS: Partial<Record<Format, string>> = FORMAT_KEYS

/** The description of a request, a folder, or the collection. */
export function DocumentationTab({
  value = "",
  onChange,
}: {
  value?: string
  onChange: (description?: string) => void
}) {
  return (
    <>
      <CodeEditor
        label="Documentation"
        language="markdown"
        value={value}
        onChange={(text) => onChange(text || undefined)}
      />
      <div className="toolbar formats" tabIndex={-1} data-field="description">
        {FORMAT_BUTTONS.map(([format, label, Icon]) => (
          <button
            key={format}
            type="button"
            className="icon-button"
            // The keyboard has them in the command palette, which keeps the selection.
            tabIndex={-1}
            aria-label={label}
            title={KEYS[format] ? `${label}  ${keyLabel(KEYS[format])}` : label}
            // The text keeps its selection.
            onMouseDown={(event) => event.preventDefault()}
            onClick={({ currentTarget }) =>
              formatMarkdown(
                currentTarget.closest<HTMLElement>(".pane")!,
                format,
              )
            }
          >
            <Icon size={13} />
          </button>
        ))}
      </div>
    </>
  )
}
