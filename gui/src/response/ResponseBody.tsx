import { EditorView } from "codemirror"
import { useContext, useMemo, useRef } from "react"
import { clearOfControls, CodeEditor } from "../editor/CodeEditor"
import { checkable, type OpenChecks, type TellValue } from "./checkValue"
import { bodyLanguage, languageOf } from "./formatBody"
import { largeValues } from "./largeValues"
import { ValueActionsContext } from "./valueActions"

const wrapped = [clearOfControls, EditorView.lineWrapping]

/** The text of a body, with the colors of its language. */
export function ResponseBody({
  text,
  raw,
  headers,
  label = "Response body",
  follow,
  wrap,
  onValue,
  onCheck,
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
  /** Gets the value at the cursor of a JSON text. Always the same function. */
  onValue?: TellValue
  /** Opens what that value offers. */
  onCheck?: OpenChecks
}) {
  const check = useRef(onCheck)
  check.current = onCheck
  const actions = useContext(ValueActionsContext)
  // Also of a body without colors, where a long value is what takes the room.
  const isJson = languageOf(raw, headers) === "json"
  const extension = useMemo(
    () => [
      wrap ? wrapped : clearOfControls,
      isJson ? largeValues(actions) : [],
      isJson && onValue
        ? checkable(onValue, (button) => check.current?.(button))
        : [],
    ],
    [wrap, isJson, actions, onValue],
  )
  return (
    <CodeEditor
      label={label}
      value={text}
      language={bodyLanguage(raw, headers)}
      extension={extension}
      follow={follow}
    />
  )
}
