import { clearOfControls, CodeEditor } from "../editor/CodeEditor"
import { bodyLanguage } from "./formatBody"

/** The text of a body, with the colors of its language. */
export function ResponseBody({
  text,
  headers,
  label = "Response body",
}: {
  text: string
  headers: Record<string, string>
  label?: string
}) {
  return (
    <CodeEditor
      label={label}
      value={text}
      language={bodyLanguage(text, headers)}
      extension={clearOfControls}
    />
  )
}
