import {
  acceptCompletion,
  autocompletion,
  startCompletion,
  type CompletionContext,
  type CompletionResult,
} from "@codemirror/autocomplete"
import { Annotation, Compartment, EditorState, Prec } from "@codemirror/state"
import {
  Decoration,
  keymap,
  placeholder as placeholderText,
  tooltips,
} from "@codemirror/view"
import { EditorView, minimalSetup } from "codemirror"
import { useEffect, useRef, useState } from "react"
import { urlParts } from "./urlParts"
import { variableMatches } from "./variableMatches"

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
  keymap.of([{ key: "Enter", run: () => true, shift: () => true }]),
]

function badges(url: string, variables?: string[]) {
  let at = 0
  return Decoration.set(
    urlParts(url).flatMap(({ text, kind }) => {
      const from = at
      at += text.length
      if (kind === "text") return []
      const missing =
        kind === "variable" && variables && !variables.includes(text.slice(1))
      return Decoration.mark({
        class: missing ? "part-variable missing" : `part-${kind}`,
        ...(missing && {
          attributes: { title: "Not defined in this environment" },
        }),
      }).range(from, at)
    }),
  )
}

/** A one-line input that shows variables as badges and completes their names. */
export function VarInput({
  value,
  variables,
  label,
  placeholder,
  onChange,
}: {
  value: string
  /** Names in the active environment; without them, no variable is marked as missing. */
  variables?: string[]
  label: string
  placeholder: string
  onChange: (value: string) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView>(null)
  const marks = useRef(new Compartment())
  const [focused, setFocused] = useState(false)
  const latest = useRef({ variables, onChange })
  latest.current = { variables, onChange }

  useEffect(() => {
    const complete = ({
      state,
      pos,
    }: CompletionContext): CompletionResult | null => {
      const found = variableMatches(
        state.doc.toString(),
        pos,
        latest.current.variables ?? [],
      )
      return (
        found && {
          from: found.start,
          to: found.end,
          options: found.names.map((name) => ({ label: `$${name}` })),
          filter: false,
          getMatch: ({ label }) => {
            const at = label.toLowerCase().indexOf(found.prefix.toLowerCase())
            return found.prefix ? [at, at + found.prefix.length] : []
          },
        }
      )
    }
    view.current = new EditorView({
      parent: host.current!,
      doc: value,
      extensions: [
        singleLine,
        minimalSetup,
        Prec.highest(keymap.of([{ key: "Tab", run: acceptCompletion }])),
        autocompletion({
          override: [complete],
          icons: false,
          tooltipClass: () => "completions",
          interactionDelay: 0,
          activateOnTypingDelay: 0,
        }),
        tooltips({ parent: document.body }),
        marks.current.of([]),
        placeholderText(placeholder),
        EditorView.contentAttributes.of({
          "aria-label": label,
          "aria-multiline": "false",
        }),
        EditorView.updateListener.of(
          ({ docChanged, transactions, state, view }) => {
            if (!docChanged || transactions.some((tr) => tr.annotation(synced)))
              return
            latest.current.onChange(state.doc.toString())
            // Typing opens the list by itself.
            if (transactions.some((tr) => tr.isUserEvent("delete")))
              startCompletion(view)
          },
        ),
      ],
    })
    return () => view.current?.destroy()
  }, [label, placeholder])

  // The value can be a normalized form of the text, so it waits for the blur.
  useEffect(() => {
    if (focused) return
    const editor = view.current!
    editor.scrollDOM.scrollLeft = 0
    if (editor.state.doc.toString() === value) return
    editor.dispatch({
      changes: { from: 0, to: editor.state.doc.length, insert: value },
      annotations: synced.of(true),
    })
  }, [value, focused])

  useEffect(() => {
    view.current!.dispatch({
      effects: marks.current.reconfigure(
        EditorView.decorations.compute(["doc"], (state) =>
          badges(state.doc.toString(), variables),
        ),
      ),
    })
  }, [variables, label, placeholder])

  return (
    <div
      className="var-input mono"
      ref={host}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    />
  )
}
