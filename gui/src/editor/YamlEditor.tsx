import { useContext, useLayoutEffect, useMemo, useRef, useState } from "react"
import { FormatButton } from "../components/FormatButton"
import { createResponseExpressionCompleter } from "../../../src/response"
import type { YamlFileKind } from "../../../src/ui/editor/yamlValidation"
import { call, type SendResult } from "../backend/noodle"
import { CodeEditor, editCode } from "./CodeEditor"
import { defineMissing } from "./variableSupport"
import { DefineVariables, VariableValues } from "./variableValues"
import { yamlSupport } from "./yamlSupport"

/** The YAML of the open request or folder. */
export interface YamlView {
  isOpen: boolean
  /** The path of the file in the collection. */
  file: string
  text: string
  problem?: string
  type: (text: string) => void
  toggle: () => void
  /** What `toggle` does, and its key. */
  label: string
  shortcut?: string
}

export function YamlEditor({
  kind,
  yaml,
  dir,
  variables,
  response,
}: {
  /** Without it, nothing completes the text. */
  kind?: YamlFileKind
  yaml: Pick<YamlView, "text" | "problem" | "type">
  dir: string
  variables?: string[]
  /** The last one, whose headers and fields complete the expressions. */
  response?: SendResult["response"]
}) {
  const readVariable = useContext(VariableValues)
  const define = useContext(DefineVariables)
  const support = useMemo(
    () =>
      kind
        ? [
            yamlSupport(kind, {
              dir,
              variables,
              readVariable,
              expressions: createResponseExpressionCompleter(response),
            }),
            define ? defineMissing(define) : [],
          ]
        : [],
    [kind, dir, variables, readVariable, response, define],
  )
  /** The text that could not be formatted, and why, unless it has a problem. */
  const [refused, setRefused] = useState<{ text: string; reason?: string }>()
  // The text on the screen, or none once the editor is closed.
  const latest = useRef<string>(null)
  useLayoutEffect(() => {
    latest.current = yaml.text
    return () => {
      latest.current = null
    }
  }, [yaml.text])
  const format = async (pane: HTMLElement) => {
    const { text } = yaml
    // As the editor counts them, a line of Windows ends with one character too.
    const source = text.replace(/\r\n?/g, "\n")
    let reason: string | undefined
    const edits = await call("formatYaml", { source }).catch((error: Error) => {
      reason = error.message
      return null
    })
    if (latest.current !== text) return // A newer text stays as it is.
    setRefused(edits ? undefined : { text, reason })
    if (edits) editCode(pane, edits)
  }
  const notFormatted = refused?.text === yaml.text
  return (
    <>
      <CodeEditor
        label="YAML"
        language="yaml"
        extension={support}
        value={yaml.text}
        onChange={yaml.type}
      />
      {/* Over the end of the text, so that a problem does not move it. */}
      <div className="toolbar over-yaml">
        {(yaml.problem || notFormatted) && (
          <p className="error body-problem" role="status" title={yaml.problem}>
            {notFormatted && "Not formatted. "}
            {yaml.problem ?? refused?.reason}
          </p>
        )}
        <FormatButton onFormat={(pane) => void format(pane)} />
      </div>
    </>
  )
}
