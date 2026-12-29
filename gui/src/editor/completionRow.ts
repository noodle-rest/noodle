import type { Completion } from "@codemirror/autocomplete"
import type { ParameterDoc } from "../../../src/scriptParameters"
import type { ScriptInstructions } from "../../../src/ui/editor/scriptCompletion"

/** A completion with an icon in its row, and its details beside the list. */
export type Row = Completion & {
  kind?:
    | "function"
    | "value"
    | "keyword"
    | "field"
    | "random"
    | "time"
    | "file"
    | "directory"
}

// Drawn here: the page must not load images, also not from its styles.
const ICONS = {
  function:
    '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 17c2 0 2.8-1 2.8-2.8V10c0-2 1-3.3 3.2-3"/><path d="M9 11.2h5.7"/>',
  value:
    '<path d="M8 21s-4-3-4-9 4-9 4-9"/><path d="M16 3s4 3 4 9-4 9-4 9"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/>',
  random:
    '<rect width="18" height="18" x="3" y="3" rx="2"/><path stroke-width="3" d="M8 8h.01M16 8h.01M12 12h.01M8 16h.01M16 16h.01"/>',
  time: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  keyword: "",
  field:
    '<path d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5a2 2 0 0 0 2 2h1"/><path d="M16 21h1a2 2 0 0 0 2-2v-5a2 2 0 0 1 2-2 2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1"/>',
  file: '<path d="M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8l6 6v12a2 2 0 0 1-2 2z"/><path d="M14 2v6h6"/>',
  directory:
    '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9L9.6 3.9A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z"/>',
}

/** The parts of a row before its name (50). */
export const rowParts = [
  {
    position: 20,
    render({ kind }: Row) {
      if (!kind) return null
      const icon = document.createElement("span")
      icon.className = "icon"
      icon.dataset.kind = kind
      icon.ariaHidden = "true"
      icon.innerHTML = `<svg viewBox="0 0 24 24">${ICONS[kind]}</svg>`
      return icon
    },
  },
]

export function text(className: string, content: string) {
  const dom = document.createElement("span")
  dom.className = className
  dom.textContent = content
  return dom
}

/** "name(first, second?)", with one parameter marked. */
export function signature(name: string, parameters?: string[], active = -1) {
  const dom = text("signature", name)
  if (!parameters) return dom
  dom.append("(")
  parameters.forEach((parameter, index) => {
    if (index) dom.append(", ")
    dom.append(text(index === active ? "active" : "", parameter))
  })
  dom.append(")")
  return dom
}

/** The details of a completion, beside the list. */
export function explanation({
  name,
  parameters,
  description,
  params,
  sample,
  example,
}: ScriptInstructions & {
  name: string
  parameters?: string[]
  description?: string
  /** What a generator can give. */
  sample?: string
}) {
  const dom = document.createElement("div")
  dom.append(signature(name, parameters))
  if (description) {
    const line = document.createElement("p")
    line.textContent = description
    dom.append(line)
  }
  if (params?.length) dom.append(parameterList(params))
  if (sample) dom.append(parameterList([{ name: "Example", text: sample }]))
  if (example) dom.append(text("code", example))
  return dom
}

/** What each parameter means. The fields of "options" show by their own name. */
export function parameterList(params: readonly ParameterDoc[]) {
  const list = document.createElement("dl")
  for (const { name, text: meaning } of params) {
    const term = document.createElement("dt")
    term.textContent = name.slice(name.indexOf(".") + 1)
    const details = document.createElement("dd")
    details.textContent = meaning
    list.append(term, details)
  }
  return list
}
