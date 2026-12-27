import { javascriptLanguage } from "@codemirror/lang-javascript"
import { json } from "@codemirror/lang-json"
import { xml } from "@codemirror/lang-xml"
import {
  HighlightStyle,
  syntaxHighlighting,
  toggleFold,
} from "@codemirror/language"
import { openSearchPanel, search } from "@codemirror/search"
import { Compartment, EditorState, type Extension } from "@codemirror/state"
import { keymap } from "@codemirror/view"
import { tags } from "@lezer/highlight"
import { basicSetup, EditorView } from "codemirror"
import { useContext, useEffect, useRef } from "react"
import type { CodeEdit } from "../../../src/ui/editor/codeFormatting"
import { generatedCode } from "./generatedCode"
import { readToEnd } from "./readToEnd"
import {
  completeVariables,
  markVariables,
  templateJson,
} from "./variableSupport"
import { VariableValues } from "./variableValues"

// The token colors of the TUI, from codeEditorStyles.ts, except for strings.
const colors = syntaxHighlighting(
  HighlightStyle.define([
    { tag: [tags.propertyName, tags.tagName], color: "var(--secondary)" },
    { tag: [tags.string, tags.attributeValue], color: "var(--accent)" },
    { tag: tags.keyword, color: "var(--secondary)" },
    { tag: tags.number, color: "var(--warning)" },
    {
      tag: [tags.bool, tags.null, tags.attributeName, tags.character],
      color: "var(--info)",
    },
    {
      tag: [
        tags.separator,
        tags.brace,
        tags.squareBracket,
        tags.angleBracket,
        tags.definitionOperator,
        tags.comment,
      ],
      color: "var(--textMuted)",
    },
  ]),
)

/** Opens the search of the editor inside the element. */
export function searchEditor(container: HTMLElement) {
  const editor = container.querySelector<HTMLElement>(".cm-editor")
  const view = editor && EditorView.findFromDOM(editor)
  if (view) openSearchPanel(view)
}

/** Changes the code of the editor inside the element. The cursor stays at its code. */
export function editCode(container: HTMLElement, edits: CodeEdit[]) {
  const editor = container.querySelector<HTMLElement>(".editor .cm-editor")
  EditorView.findFromDOM(editor!)?.dispatch({
    changes: edits.map(({ offset, length, content }) => ({
      from: offset,
      to: offset + length,
      insert: content,
    })),
  })
}

// Response text is untrusted: it only ever becomes editor text, never markup.
/** --body-controls in panes.css. */
const BODY_CONTROLS = 62

/** What scrolls into view, such as a match of the search, stops above them. */
export const clearOfControls = EditorView.scrollMargins.of(() => ({
  bottom: BODY_CONTROLS,
}))

/**
 * Keeps the cursor above the controls that cover the end of a body. CodeMirror
 * also hides the completions of a line that it counts as covered.
 */
const aboveControls = [
  clearOfControls,
  // So that the last line can scroll there.
  EditorView.contentAttributes.of({
    style: `padding-bottom: ${BODY_CONTROLS}px`,
  }),
]

const LANGUAGES = { ...generatedCode, javascript: javascriptLanguage }

export function CodeEditor({
  value,
  language,
  label,
  template,
  variables,
  extension,
  onChange,
}: {
  value: string
  /** Code is generated code; in a script, "#" starts a comment. */
  language?: "json" | "xml" | "code" | "script" | "javascript"
  label: string
  /** The text of a request body, with variables, `$random`, and `$time`. */
  template?: boolean
  /** Names in the active environment, when they are known. */
  variables?: string[]
  /** What supports code that is not a template, such as completion. */
  extension?: Extension
  /** Without it, the editor is read-only. */
  onChange?: (value: string) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView>(null)
  const support = useRef(new Compartment())
  const changed = useRef(onChange)
  changed.current = onChange
  const readVariable = useContext(VariableValues)
  const readOnly = !onChange

  useEffect(() => {
    view.current = new EditorView({
      parent: host.current!,
      doc: value,
      extensions: [
        // First, because Ctrl+G also finds the next match outside a Mac.
        keymap.of([{ key: "Ctrl-g", run: toggleFold }]),
        basicSetup,
        search({ top: true }),
        colors,
        language === "json"
          ? template
            ? templateJson
            : json()
          : language === "xml"
            ? xml()
            : language
              ? LANGUAGES[language]
              : [],
        readOnly && (language === "json" || language === "xml")
          ? readToEnd
          : [],
        support.current.of([]),
        readOnly ? [] : aboveControls,
        EditorState.readOnly.of(readOnly),
        EditorView.contentAttributes.of({ "aria-label": label }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) changed.current?.(update.state.doc.toString())
        }),
      ],
    })
    return () => view.current?.destroy()
    // The next effect applies later values without losing undo and scrolling.
  }, [language, readOnly, label, template])

  useEffect(() => {
    if (extension)
      view.current!.dispatch({
        effects: support.current.reconfigure(extension),
      })
    if (!template) return
    const body = language === "json" ? "json" : "text"
    view.current!.dispatch({
      effects: support.current.reconfigure([
        markVariables(variables, body),
        completeVariables(variables, body, false, undefined, readVariable),
      ]),
    })
  }, [language, readOnly, label, template, variables, readVariable, extension])

  useEffect(() => {
    const editor = view.current!
    if (editor.state.doc.toString() === value) return
    editor.dispatch({
      changes: { from: 0, to: editor.state.doc.length, insert: value },
    })
  }, [value])

  return <div className="editor" ref={host} />
}
