import type { CompletionSource } from "@codemirror/autocomplete"
import {
  Annotation,
  Compartment,
  EditorState,
  Transaction,
  type Extension,
} from "@codemirror/state"
import {
  Decoration,
  keymap,
  placeholder as placeholderText,
} from "@codemirror/view"
import { EditorView, minimalSetup } from "codemirror"
import { useContext, useEffect, useRef, useState } from "react"
import type { ParamEntry } from "../../../src/schema"
import { urlParts } from "./urlParts"
import type { BodyCompletion } from "../../../src/ui/variable-completion/variableCompletion"
import {
  completeVariables,
  defineMissing,
  markVariables,
  variableMark,
} from "./variableSupport"
import { DefineVariables, hoverValue, VariableValues } from "./variableValues"

/** Marks a change that did not come from the person typing. */
const synced = Annotation.define<boolean>()

const singleLine = [
  EditorState.transactionFilter.of((change) => {
    const { newDoc } = change
    if (newDoc.lines === 1) return change
    const breaks = Array.from({ length: newDoc.lines - 1 }, (_, index) => {
      const { to } = newDoc.line(index + 1)
      return { from: to, to: to + 1 }
    })
    return [change, { changes: breaks, sequential: true }]
  }),
  keymap.of([
    {
      key: "Enter",
      run: ({ dom }) => {
        dom.closest("form")?.requestSubmit() // Like any other input.
        return true
      },
      shift: () => true,
    },
  ]),
]

/** The `$` or `:` before a name, which shows only while editing. */
const sign = Decoration.mark({ class: "part-sign" })

const markUrl = (variables?: string[]) =>
  EditorView.decorations.compute(["doc"], (state) => {
    let at = 0
    return Decoration.set(
      urlParts(state.doc.toString()).flatMap(({ text, kind }) => {
        const from = at
        at += text.length
        if (kind === "text") return []
        const name = text.slice(1)
        const missing =
          kind === "variable" && variables && !variables.includes(name)
        const mark = variableMark(`part-${kind}`, missing, name).range(from, at)
        return kind === "query" ? mark : [mark, sign.range(from, from + 1)]
      }),
    )
  })

const NO_MARKS: Extension = []

/** An input that shows variables as badges and completes their names. */
export function VarInput({
  id,
  "aria-describedby": describedBy,
  "aria-invalid": invalid = false,
  value,
  variables,
  url,
  pathParams = [],
  body,
  paths,
  complete,
  marks = NO_MARKS,
  hidden,
  multiline,
  label,
  placeholder = "",
  jump,
  onChange,
}: {
  /** Of the text itself, for its label. Fixed for the life of the input. */
  id?: string
  "aria-describedby"?: string
  "aria-invalid"?: boolean
  value: string
  /** Names in the active environment; without them, no variable is marked as missing. */
  variables?: string[]
  /** Also marks path parameters and the query. */
  url?: boolean
  /** Of the URL, to show their values. */
  pathParams?: ParamEntry[]
  /** Part of a body, where `$random` and `$time` work too. */
  body?: BodyCompletion
  /** The value is a file, so paths complete too. */
  paths?: boolean
  /** Completes something else than a variable. Must keep its identity. */
  complete?: CompletionSource
  /** Shows parts of the text as something else than a variable. Must keep its identity. */
  marks?: Extension
  /** A secret: shows dots, except for its variables. */
  hidden?: boolean
  /** Keeps line breaks, of a private key for example. Fixed for the life of the input. */
  multiline?: boolean
  label: string
  placeholder?: string
  /** The letter of the jump mode. */
  jump?: string
  onChange: (value: string) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView>(null)
  const support = useRef(new Compartment())
  const [focused, setFocused] = useState(false)
  /** The next value comes from this field. */
  const typed = useRef(false)
  const changed = useRef(onChange)
  changed.current = onChange
  const readVariable = useContext(VariableValues)
  const define = useContext(DefineVariables)
  const params = useRef(pathParams)
  params.current = pathParams

  useEffect(() => {
    view.current = new EditorView({
      parent: host.current!,
      doc: value,
      extensions: [
        multiline ? [] : singleLine,
        minimalSetup,
        support.current.of([]),
        EditorView.contentAttributes.of({
          "aria-label": label,
          "aria-multiline": String(!!multiline),
          ...(id && { id }),
          ...(describedBy && { "aria-describedby": describedBy }),
        }),
        EditorView.updateListener.of(({ docChanged, transactions, state }) => {
          if (!docChanged || transactions.some((tr) => tr.annotation(synced)))
            return
          typed.current = true
          changed.current(state.doc.toString())
        }),
      ],
    })
    return () => view.current?.destroy()
  }, [label])

  // The value can be a normalized form of what was typed, so that waits for the
  // blur. A change from elsewhere, such as another app, does not.
  useEffect(() => {
    if (focused && typed.current) return
    const editor = view.current!
    if (!focused) editor.scrollDOM.scrollLeft = 0
    if (editor.state.doc.toString() === value) return
    editor.dispatch({
      changes: { from: 0, to: editor.state.doc.length, insert: value },
      // Undo must not bring back the text of a removed row.
      annotations: [synced.of(true), Transaction.addToHistory.of(false)],
    })
  }, [value, focused])
  // Typing can also leave the value as it was.
  useEffect(() => {
    typed.current = false
  })

  useEffect(() => {
    view.current!.dispatch({
      effects: support.current.reconfigure([
        placeholderText(placeholder),
        EditorView.contentAttributes.of({ "aria-invalid": String(invalid) }),
        url ? markUrl(variables) : markVariables(variables, body),
        marks,
        define ? defineMissing(define) : [],
        completeVariables(
          variables,
          body,
          paths,
          host.current!.closest("dialog") ?? undefined,
          readVariable,
          complete,
        ),
        url
          ? hoverValue((text, at) => {
              let end = 0
              const part = urlParts(text).find(
                ({ text }) => at < (end += text.length),
              )
              if (part?.kind !== "path") return
              const name = part.text.slice(1)
              const value =
                params.current.find((it) => it.name === name)?.value ?? ""
              return {
                start: end - part.text.length,
                end,
                read: async () => ({ value }),
              }
            })
          : [],
      ]),
    })
  }, [
    variables,
    url,
    body,
    paths,
    complete,
    marks,
    label,
    placeholder,
    readVariable,
    define,
    invalid,
  ])

  return (
    <div
      className={hidden ? "var-input mono hidden-text" : "var-input mono"}
      data-jump={jump}
      ref={host}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    />
  )
}
