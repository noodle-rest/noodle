import { ensureSyntaxTree } from "@codemirror/language"
import type { EditorState, Extension } from "@codemirror/state"
import {
  Decoration,
  type EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from "@codemirror/view"
import type { SyntaxNode } from "@lezer/common"
import type { ResponseAssertion } from "../../../src/schema"
import type { VisualRow } from "./visualRows"

/** A value of a JSON response that a check can name. */
export interface CheckedValue {
  /** Its path, such as body.users[0].id. */
  expression: string
  /** For a variable that gets it. */
  name: string
  type: "object" | "array" | "string" | "number" | "boolean" | "null"
  /** Only of a text, number, or boolean. */
  value?: string | number | boolean
}

/** The names in an expression; one with a dot or a space cannot be in it. */
const NAME = /^[A-Za-z_][\w-]*$/

/** A value by the names and places that lead to it, or nothing when no check can. */
export function checkedValue(
  path: (string | number)[],
  json: string,
): CheckedValue | undefined {
  const names = path.filter((part) => typeof part === "string")
  if (!names.every((name) => NAME.test(name))) return
  const value = /^[{[]/.test(json) ? undefined : (JSON.parse(json) as unknown)
  return {
    expression: `body${path.map((part) => (typeof part === "string" ? `.${part}` : `[${part}]`)).join("")}`,
    name: names.at(-1)?.replace(/-/g, "_") ?? "value",
    type: json.startsWith("{")
      ? "object"
      : json.startsWith("[")
        ? "array"
        : value === null
          ? "null"
          : (typeof value as "string" | "number" | "boolean"),
    ...(value !== undefined &&
      value !== null && { value: value as CheckedValue["value"] }),
  }
}

const VALUE = /^(Object|Array|String|Number|True|False|Null)$/

const childrenOf = (node: SyntaxNode) => {
  const found: SyntaxNode[] = []
  for (let child = node.firstChild; child; child = child.nextSibling)
    if (VALUE.test(child.name)) found.push(child)
  return found
}

/** The value at the cursor of a JSON text, or else the one that starts in its line. */
export function valueAt(
  state: EditorState,
  head: number,
): CheckedValue | undefined {
  const line = state.doc.lineAt(head)
  const tree = ensureSyntaxTree(state, line.to, 100)
  if (!tree) return
  const nodeAt = (at: number): SyntaxNode | null => {
    let node: SyntaxNode | null = tree.resolveInner(at, 1)
    while (node && !VALUE.test(node.name) && node.name !== "Property")
      node = node.parent
    return node
  }
  const start = line.from + /^\s*/.exec(line.text)![0].length
  let node = nodeAt(head)
  // Beside a value, the cursor is in the object or list around the whole line.
  if (!node || node.from < line.from) node = nodeAt(start)
  if (node?.name === "Property") node = childrenOf(node)[0] ?? null
  if (!node) return
  const json = state.sliceDoc(node.from, node.to)
  const path: (string | number)[] = []
  for (let at = node; at.parent; at = at.parent) {
    const { parent } = at
    if (parent.name === "Array")
      path.unshift(childrenOf(parent).findIndex(({ from }) => from === at.from))
    else if (parent.name === "Property")
      path.unshift(
        JSON.parse(
          state.sliceDoc(parent.firstChild!.from, parent.firstChild!.to),
        ) as string,
      )
  }
  return checkedValue(path, json)
}

/** The same for a row of the Visual view. */
export function valueOfRow(rows: readonly VisualRow[], at: number) {
  const path: (string | number)[] = []
  let child = rows[at]!
  for (let i = at - 1; i >= 0; i--) {
    const parent = rows[i]!
    if (parent.depth >= child.depth) continue
    const { label } = child.node
    path.unshift(
      parent.node.kind === "array" ? Number(label.slice(1, -1)) : label,
    )
    child = parent
  }
  const { kind, value, large } = rows[at]!.node
  return checkedValue(
    path,
    kind === "object"
      ? "{"
      : kind === "array"
        ? "["
        : large
          ? JSON.stringify(large.value)
          : value,
  )
}

export type TellValue = (value?: CheckedValue) => void

/** The JSONPath of an expression, which the filter of the source reads. */
export const jsonPathOf = (expression: string) =>
  `$${expression
    .slice("body".length)
    .replace(/\.([\w-]*-[\w-]*)/g, (_, name: string) => `['${name}']`)}`

/** Opens what a value offers, at the button beside it. */
export type OpenChecks = (button: DOMRect) => void
export const CHECK_LABEL = "Check this value"
/** Of a longer line, only a part is on the page, and that can be without its end. */
const LONG_LINE = 2000

class CheckButton extends WidgetType {
  constructor(readonly open: OpenChecks) {
    super()
  }
  override eq() {
    return true
  }
  override toDOM(view: EditorView) {
    const button = document.createElement("button")
    button.type = "button"
    button.className = "value-action check-value"
    button.tabIndex = -1
    button.dataset.letter = "a"
    button.dataset.tip = `${CHECK_LABEL}  A`
    button.ariaLabel = CHECK_LABEL
    button.ariaHasPopup = "menu"
    // ListChecks, drawn here because this is no React.
    button.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 5h8"/><path d="M13 12h8"/><path d="M13 19h8"/><path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/></svg>'
    // The text keeps the focus, because the keys work in it.
    button.onmousedown = (event) => event.preventDefault()
    button.onclick = () => {
      view.focus()
      this.open(button.getBoundingClientRect())
    }
    return button
  }
  override ignoreEvent() {
    return true
  }
}

/** Tells the app which value is at the cursor, and shows the button for its checks beside its line. */
export const checkable = (tell: TellValue, open: OpenChecks): Extension =>
  ViewPlugin.fromClass(
    class {
      marks: DecorationSet = Decoration.none
      /** Not before the user goes into the text: its cursor starts at the first line. */
      isUsed: boolean
      constructor(view: EditorView) {
        this.isUsed = view.hasFocus
        this.read(view)
      }
      update({
        docChanged,
        selectionSet,
        focusChanged,
        transactions,
        view,
      }: ViewUpdate) {
        // Folding moves the end of the line.
        const hasEffects = transactions.some(({ effects }) => effects.length)
        if (selectionSet || view.hasFocus) this.isUsed = true
        // Another response.
        else if (docChanged) this.isUsed = false
        if (docChanged || selectionSet || focusChanged || hasEffects)
          this.read(view)
      }
      read(view: EditorView) {
        const { state } = view
        const { head } = state.selection.main
        let value: CheckedValue | undefined
        try {
          value = this.isUsed ? valueAt(state, head) : undefined
        } catch {
          // The text is not the JSON that it looks like.
        }
        const { from, length } = state.doc.lineAt(head)
        this.marks = value
          ? Decoration.set(
              Decoration.widget({
                widget: new CheckButton(open),
                side: length > LONG_LINE ? -1 : 1,
              }).range(length > LONG_LINE ? from : view.lineBlockAt(head).to),
            )
          : Decoration.none
        tell(value)
      }
      destroy() {
        tell(undefined)
      }
    },
    { decorations: ({ marks }) => marks },
  )

/** A longer text makes no good check, and its row would be hard to read. */
const MAX_TEXT = 1000
const SHOWN = 40
const TYPES = {
  object: ["isObject", "an object"],
  array: ["isArray", "an array"],
  string: ["isString", "a string"],
  number: ["isNumber", "a number"],
  boolean: ["isBoolean", "a boolean"],
  null: ["isNull", "null"],
} as const

/** The checks that a value offers, with the words that end "Check that it". */
export function checksOf({ expression, type, value }: CheckedValue): {
  equals?: { label: string; check: ResponseAssertion }
  exists: { label: string; check: ResponseAssertion }
  type: { label: string; check: ResponseAssertion }
} {
  const text = JSON.stringify(value)
  const [operator, words] = TYPES[type]
  return {
    // A number such as 1e999 has no text in JSON.
    ...(value !== undefined &&
      text !== "null" &&
      text!.length <= MAX_TEXT && {
        equals: {
          label: `equals ${text!.length > SHOWN ? `${text!.slice(0, SHOWN)}…` : text}`,
          check: {
            expression,
            operator: "equals",
            // Else a check would read $name as a variable.
            value:
              typeof value === "string" ? value.replaceAll("$", "$$$$") : value,
          },
        },
      }),
    exists: { label: "exists", check: { expression, operator: "exists" } },
    type: { label: `is ${words}`, check: { expression, operator } },
  }
}

/** A name for a variable that is not in use yet. */
export function freeName(name: string, used: object) {
  let free = name
  for (let at = 2; Object.hasOwn(used, free); at++) free = `${name}_${at}`
  return free
}
