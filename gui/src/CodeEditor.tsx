import { json } from "@codemirror/lang-json"
import { xml } from "@codemirror/lang-xml"
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language"
import { openSearchPanel, search } from "@codemirror/search"
import { EditorState } from "@codemirror/state"
import { tags } from "@lezer/highlight"
import { basicSetup, EditorView } from "codemirror"
import { useEffect, useRef } from "react"

const colors = syntaxHighlighting(
  HighlightStyle.define([
    { tag: tags.propertyName, color: "var(--text)" },
    { tag: tags.tagName, color: "var(--info)" },
    { tag: [tags.string, tags.attributeValue], color: "var(--success)" },
    { tag: tags.number, color: "var(--warning)" },
    { tag: [tags.bool, tags.null], color: "var(--info)" },
    {
      tag: [tags.separator, tags.brace, tags.squareBracket, tags.angleBracket],
      color: "var(--muted)",
    },
    { tag: tags.attributeName, color: "var(--accent)" },
    { tag: tags.comment, color: "var(--muted)" },
  ]),
)

/** Opens the search of the editor inside the element. */
export function searchEditor(container: HTMLElement) {
  const editor = container.querySelector<HTMLElement>(".cm-editor")
  const view = editor && EditorView.findFromDOM(editor)
  if (view) openSearchPanel(view)
}

// Response text is untrusted: it only ever becomes editor text, never markup.
export function CodeEditor({
  value,
  language,
  label,
  onChange,
}: {
  value: string
  language?: "json" | "xml"
  label: string
  /** Without it, the editor is read-only. */
  onChange?: (value: string) => void
}) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView>(null)
  const changed = useRef(onChange)
  changed.current = onChange
  const readOnly = !onChange

  useEffect(() => {
    view.current = new EditorView({
      parent: host.current!,
      doc: value,
      extensions: [
        basicSetup,
        search({ top: true }),
        colors,
        language === "json" ? json() : language === "xml" ? xml() : [],
        EditorState.readOnly.of(readOnly),
        EditorView.contentAttributes.of({ "aria-label": label }),
        EditorView.updateListener.of((update) => {
          if (update.docChanged) changed.current?.(update.state.doc.toString())
        }),
      ],
    })
    return () => view.current?.destroy()
    // The next effect applies later values without losing undo and scrolling.
  }, [language, readOnly, label])

  useEffect(() => {
    const editor = view.current!
    if (editor.state.doc.toString() === value) return
    editor.dispatch({
      changes: { from: 0, to: editor.state.doc.length, insert: value },
    })
  }, [value])

  return <div className="editor" ref={host} />
}
