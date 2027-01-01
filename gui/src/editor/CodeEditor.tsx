import { javascriptLanguage } from "@codemirror/lang-javascript"
import { json } from "@codemirror/lang-json"
import { xml } from "@codemirror/lang-xml"
import { yaml } from "@codemirror/lang-yaml"
import {
  HighlightStyle,
  syntaxHighlighting,
  toggleFold,
} from "@codemirror/language"
import { openSearchPanel, search } from "@codemirror/search"
import {
  Compartment,
  EditorState,
  Transaction,
  type Extension,
} from "@codemirror/state"
import { keymap } from "@codemirror/view"
import { tags } from "@lezer/highlight"
import { basicSetup, EditorView, minimalSetup } from "codemirror"
import { createContext, useContext, useEffect, useRef } from "react"
import type { CodeEdit } from "../../../src/ui/editor/codeFormatting"
import { hideLargeJsonStrings } from "../../../src/ui/largeValue"
import { generatedCode } from "./generatedCode"
import { format, liveMarkdown } from "./liveMarkdown"
import type { Format } from "./markdownFormats"
import { readToEnd } from "./readToEnd"
import {
  completeVariables,
  defineMissing,
  markVariables,
  templateJson,
} from "./variableSupport"
import { DefineVariables, VariableValues } from "./variableValues"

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

/** Plain text is a string in YAML, and a paragraph in Markdown. */
const yamlText = syntaxHighlighting(
  HighlightStyle.define([{ tag: tags.content, color: "var(--accent)" }]),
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

/** Formats the selected text of the Markdown editor inside the element. */
export function formatMarkdown(container: HTMLElement, name: Format) {
  const editor = container.querySelector<HTMLElement>(".editor .cm-editor")
  format(EditorView.findFromDOM(editor!)!, name)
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

/** Not with scrollIntoView, which stops early when much text was added. */
const toEnd = ({ scrollDOM }: EditorView) =>
  scrollDOM.scrollTo(0, scrollDOM.scrollHeight)

/** Adds text, and stays at the end when the end is in view. */
function append(editor: EditorView, insert: string, follow?: boolean) {
  const { scrollTop, scrollHeight, clientHeight } = editor.scrollDOM
  const atEnd = scrollTop + clientHeight > scrollHeight - 30
  editor.dispatch({ changes: { from: editor.state.doc.length, insert } })
  if (atEnd && (scrollTop > 0 || follow)) toEnd(editor)
}

/** Whether every editor breaks long lines, from the settings. */
export const WrapLines = createContext(false)
const wrapping = (on: boolean) => (on ? EditorView.lineWrapping : [])

/** CodeMirror can stop for seconds when it breaks a line of some 300,000. */
const WRAP_LIMIT = 50_000

function hasShortLines(text: string) {
  for (let start = 0; start < text.length;) {
    const found = text.indexOf("\n", start)
    const end = found < 0 ? text.length : found
    if (end - start > WRAP_LIMIT) return false
    start = end + 1
  }
  return true
}

/** The same for one string of some 2,000,000, but a shorter one is no problem. */
const WRAP_VALUE_LIMIT = 1_000_000

function canWrap(text: string) {
  if (hasShortLines(text)) return true
  const { text: rest, values } = hideLargeJsonStrings(text)
  return (
    hasShortLines(rest) &&
    values.every(({ token }) => token.length <= WRAP_VALUE_LIMIT)
  )
}

const LANGUAGES = {
  ...generatedCode,
  javascript: javascriptLanguage,
  markdown: liveMarkdown,
  yaml: [yaml(), yamlText],
}

export function CodeEditor({
  value,
  language,
  label,
  template,
  variables,
  extension,
  follow,
  onChange,
}: {
  value: string
  /** Code is generated code; in a script, "#" starts a comment. */
  language?:
    | "json"
    | "xml"
    | "yaml"
    | "code"
    | "script"
    | "javascript"
    | "markdown"
  label: string
  /** The text of a request body, with variables, `$random`, and `$time`. */
  template?: boolean
  /** Names in the active environment, when they are known. */
  variables?: string[]
  /** What supports code that is not a template, such as completion. */
  extension?: Extension
  /** Starts at the end, and stays there while text arrives. */
  follow?: boolean
  /** Without it, the editor is read-only. */
  onChange?: (value: string) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView>(null)
  /** The value in the editor, which has its own line breaks. */
  const shown = useRef(value)
  /** The texts of this editor that did not come back as the value yet. */
  const reported = useRef<string[]>([])
  const support = useRef(new Compartment())
  const wrap = useRef(new Compartment())
  const wrapLines = useContext(WrapLines) && canWrap(value)
  const changed = useRef(onChange)
  changed.current = onChange
  const readVariable = useContext(VariableValues)
  const define = useContext(DefineVariables)
  const readOnly = !onChange

  useEffect(() => {
    shown.current = value
    reported.current = []
    view.current = new EditorView({
      parent: host.current!,
      doc: value,
      extensions: [
        // First, because Ctrl+G also finds the next match outside a Mac.
        keymap.of([{ key: "Ctrl-g", run: toggleFold }]),
        language === "markdown" ? minimalSetup : basicSetup,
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
        wrap.current.of(wrapping(wrapLines)),
        readOnly ? [] : aboveControls,
        EditorState.readOnly.of(readOnly),
        EditorView.contentAttributes.of({ "aria-label": label }),
        EditorView.updateListener.of((update) => {
          if (!update.docChanged || !changed.current) return
          // A new value from outside is not an edit, which would be saved again.
          if (
            update.transactions.some((it) => it.annotation(Transaction.remote))
          )
            return
          const text = update.state.doc.toString()
          reported.current.push(text)
          changed.current(text)
        }),
      ],
    })
    // Its height is only known after it measured itself.
    const start = follow
      ? requestAnimationFrame(() => toEnd(view.current!))
      : undefined
    return () => {
      if (start) cancelAnimationFrame(start)
      view.current?.destroy()
    }
    // The next effect applies later values without losing undo and scrolling.
  }, [language, readOnly, label, template])

  useEffect(() => {
    view.current!.dispatch({
      effects: wrap.current.reconfigure(wrapping(wrapLines)),
    })
  }, [wrapLines])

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
        define ? defineMissing(define) : [],
        completeVariables(variables, body, false, undefined, readVariable),
      ]),
    })
  }, [
    language,
    readOnly,
    label,
    template,
    variables,
    readVariable,
    define,
    extension,
  ])

  useEffect(() => {
    const editor = view.current!
    const before = shown.current
    shown.current = value
    // Text that still arrives goes to the end, which keeps the folds, the selection,
    // and the place. Not after half of a line break.
    if (readOnly && before && value.startsWith(before) && !/\r$/.test(before)) {
      if (value.length > before.length)
        append(editor, value.slice(before.length), follow)
      return
    }
    // An older text of its own: what was typed after it is still on its way.
    if (reported.current.includes(value)) return
    if (editor.state.doc.toString() === value) return
    editor.dispatch({
      changes: { from: 0, to: editor.state.doc.length, insert: value },
      annotations: Transaction.remote.of(true),
    })
  }, [value])
  // Now a value that is not the text of the editor comes from elsewhere again.
  useEffect(() => {
    if (reported.current.at(-1) === value) reported.current = []
  })

  return (
    <div
      className={language === "markdown" ? "editor markdown" : "editor"}
      ref={host}
    />
  )
}
