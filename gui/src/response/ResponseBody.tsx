import { formatJson } from "../../../src/lang/formatJson"
import { bodyFiletype } from "../../../src/ui/format"
import { CodeEditor } from "../editor/CodeEditor"

const FORMAT_LIMIT = 5 * 1024 * 1024

export function ResponseBody({
  text,
  headers,
  label = "Response body",
}: {
  text: string
  headers: Record<string, string>
  label?: string
}) {
  const isJson = /^\s*[[{]/.test(text)
  return (
    <CodeEditor
      label={label}
      value={isJson && text.length <= FORMAT_LIMIT ? formatJson(text) : text}
      language={
        text.length > FORMAT_LIMIT
          ? undefined
          : isJson
            ? "json"
            : bodyFiletype(headers) === "xml"
              ? "xml"
              : undefined
      }
    />
  )
}
