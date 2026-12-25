import { json } from "@codemirror/lang-json"
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { tags } from "@lezer/highlight"
import { basicSetup, EditorView } from "codemirror"
import { useEffect, useRef } from "react"
import { formatJson } from "../../src/lang/formatJson"

const FORMAT_LIMIT = 5 * 1024 * 1024

const colors = syntaxHighlighting(
  HighlightStyle.define([
    { tag: tags.propertyName, color: "var(--info)" },
    { tag: tags.string, color: "var(--success)" },
    { tag: [tags.number, tags.bool, tags.null], color: "var(--warning)" },
  ]),
)

function prepare(body: string): { doc: string; isJson: boolean } {
  if (body.length > FORMAT_LIMIT || !/^\s*[[{]/.test(body))
    return { doc: body, isJson: false }
  try {
    return { doc: formatJson(body), isJson: true }
  } catch {
    return { doc: body, isJson: false }
  }
}

// The body is untrusted: it only ever becomes editor text, never markup.
export function ResponseBody({ body }: { body: string }) {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const { doc, isJson } = prepare(body)
    const view = new EditorView({
      parent: host.current!,
      doc,
      extensions: [
        basicSetup,
        colors,
        isJson ? json() : [],
        EditorState.readOnly.of(true),
        EditorView.contentAttributes.of({ "aria-label": "Response body" }),
      ],
    })
    return () => view.destroy()
  }, [body])
  return <div className="editor" ref={host} />
}
