import { clearOfControls, CodeEditor } from "../editor/CodeEditor"
import { bodyLanguage } from "./formatBody"

/** The text of a body, with the colors of its language. */
export function ResponseBody({
  text,
  raw,
  headers,
  label = "Response body",
}: {
  text: string
  /** The text as it came, whose size decides about the colors. */
  raw: string
  headers: Record<string, string>
  label?: string
}) {
  return (
    <CodeEditor
      label={label}
      value={text}
      language={bodyLanguage(raw, headers)}
      extension={clearOfControls}
    />
  )
}
