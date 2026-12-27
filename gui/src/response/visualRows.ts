import {
  visualChildren,
  visualMatches,
  visualSummary,
  type VisualNode,
} from "../../../src/ui/responseVisual"

/** A line of the Visual view: a value, or an object or list that can be open. */
export interface VisualRow {
  node: VisualNode
  depth: number
  /** The characters of the longest name beside it, so that their values line up. */
  nameLength: number
  isOpen: boolean
  /** How many of the items of a list the filter kept. */
  kept?: number
  /** The first fields of an item in a list, which make the columns of a table. */
  cells?: { label: string; value: string }[]
}

const COLUMNS = 3
/** A longer name moves only its own value, like in the terminal app. */
const MAX_NAME = 24
/** Deeper rows stay in view. */
const MAX_INDENT = 12
export const indentOf = (depth: number) => 16 * Math.min(depth, MAX_INDENT)

/** The rows in view of the filter and of what is open. */
export function visualRows(
  root: VisualNode,
  opened: ReadonlySet<number>,
  /** Without upper case, or empty. */
  needle: string,
  /** What the user opened and closed while the filter shows. */
  turned: ReadonlyMap<number, boolean>,
): { rows: VisualRow[]; matches: number } {
  const matching = visualMatches(root, needle)
  if (needle && !matching.has(root.id)) return { rows: [], matches: 0 }
  const rows: VisualRow[] = []
  const pending: Omit<VisualRow, "isOpen">[] = [
    { node: root, depth: 0, nameLength: 0 },
  ]
  while (pending.length) {
    const next = pending.pop()!
    const { node, depth } = next
    const isOpen =
      node.kind !== "value" &&
      ((needle ? turned.get(node.id) : undefined) ??
        (opened.has(node.id) ||
          node.children.some((child) => matching.has(child.id))))
    const children = visualChildren(node, needle, matching)
    rows.push({
      ...next,
      isOpen,
      ...(children !== node.children && { kept: children.length }),
    })
    if (!isOpen) continue
    let nameLength = 0
    for (const { label } of children)
      nameLength = Math.max(nameLength, Math.min(label.length, MAX_NAME))
    for (const child of children.toReversed())
      pending.push({
        node: child,
        depth: depth + 1,
        nameLength,
        ...(node.kind === "array" &&
          child.kind === "object" &&
          child.children.length > 0 && {
            cells: child.children.slice(0, COLUMNS).map((field) => ({
              label: field.label,
              value: visualSummary(field),
            })),
          }),
      })
  }
  return { rows, matches: needle ? countMatches(root, needle) : 0 }
}

/** How many names and values contain the text; `visualMatches` adds their parents. */
function countMatches(root: VisualNode, needle: string) {
  let count = 0
  const pending = [root]
  while (pending.length) {
    const { label, value, children } = pending.pop()!
    if (
      label.toLowerCase().includes(needle) ||
      value.toLowerCase().includes(needle)
    )
      count++
    for (const child of children) pending.push(child)
  }
  return count
}

/** The names that JSONPath reads in another way, unless they start with a backtick. */
const SPECIAL_NAME = /^[@*~^?(]|^(\$|\.\.)$|^-?\d*:/

/** The names that it cannot read at all, only compare. */
const UNREADABLE_NAME = /[[\];]|^\^$/

/** The JSONPath of a JSON row, which the filter of the source reads. */
export function pathOf(rows: readonly VisualRow[], at: number): string {
  let path = ""
  let child = rows[at]!
  for (let i = at - 1; i >= 0; i--) {
    const parent = rows[i]!
    if (parent.depth >= child.depth) continue
    const { label } = child.node
    path =
      (parent.node.kind === "array"
        ? label
        : /^[a-z_]\w*$/i.test(label)
          ? `.${label}`
          : UNREADABLE_NAME.test(label)
            ? `[?(@property === ${JSON.stringify(label)})]`
            : `['${SPECIAL_NAME.test(label) ? "`" : ""}${label.replace(/[\\']/g, "\\$&")}']`) +
      path
    child = parent
  }
  return `$${path}`
}

/** The text of a value: a JSON string without its quotes and escapes. */
export function valueText({ value }: VisualNode, isJson: boolean): string {
  return isJson && value.startsWith('"') ? (JSON.parse(value) as string) : value
}

/** The class that gives a JSON value the color it has in the source. */
export const valueClass = (value: string, isJson: boolean) =>
  !isJson
    ? undefined
    : value.startsWith('"')
      ? "tok-string"
      : /^-?\d/.test(value)
        ? "tok-number"
        : /^(true|false|null)$/.test(value)
          ? "tok-bool"
          : undefined
