import { EditorView } from "codemirror"
import { clearOfControls, CodeEditor } from "../editor/CodeEditor"
import { bodyLanguage } from "./formatBody"

const wrapped = [clearOfControls, EditorView.lineWrapping]

/** The text of a body, with the colors of its language. */
export function ResponseBody({
  text,
  raw,
  headers,
  label = "Response body",
  follow,
  wrap,
}: {
  text: string
  /** The text as it came, whose size decides about the colors. */
  raw: string
  headers: Record<string, string>
  label?: string
  /** Shows the end of the text, while more arrives. */
  follow?: boolean
  /** Breaks long lines instead of scrolling to their end. */
  wrap?: boolean
}) {
  return (
    <CodeEditor
      label={label}
      value={text}
      language={bodyLanguage(raw, headers)}
      extension={wrap ? wrapped : clearOfControls}
      follow={follow}
    />
  )
}
