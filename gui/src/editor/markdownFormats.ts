import { syntaxTree } from "@codemirror/language"
import {
  EditorSelection,
  type ChangeSpec,
  type EditorState,
  type SelectionRange,
  type TransactionSpec,
} from "@codemirror/state"
import type { SyntaxNode } from "@lezer/common"

/** The text of a node between its signs, such as the word in **word**. */
export function inner(node: SyntaxNode): { from: number; to: number } {
  if (node.name === "Escape") return { from: node.from + 1, to: node.to }
  const signs: SyntaxNode[] = []
  for (let child = node.firstChild; child; child = child.nextSibling)
    if (child.name.endsWith("Mark")) signs.push(child)
  const [open, close] = signs
  return open && close
    ? { from: open.to, to: close.from }
    : { from: node.from, to: node.to }
}

/** The closest node with this name around all of the selection. */
function around(
  state: EditorState,
  { from, to }: SelectionRange,
  name: string,
) {
  for (const side of [1, -1] as const)
    for (
      let node: SyntaxNode | null = syntaxTree(state).resolveInner(from, side);
      node;
      node = node.parent
    )
      if (node.name === name && node.from <= from && node.to >= to) return node
  return null
}

/** The start of a line before its text: the quote, then a heading or an item. */
const START =
  /^(\s*(?:> ?)*)(#{1,6}\s+|[-*+]\s+\[[ xX]\]\s+|[-*+]\s+|\d+[.)]\s+)?/

/** The selected lines, without one that is only reached at its start. */
const linesOf = (state: EditorState, { from, to }: SelectionRange) => {
  const first = state.doc.lineAt(from).number
  const last = state.doc.lineAt(Math.max(from, to - 1)).number
  return Array.from({ length: last - first + 1 }, (_, at) =>
    state.doc.line(first + at),
  )
}

const signsOf = (state: EditorState, node: SyntaxNode): ChangeSpec[] => {
  const { from, to } = inner(node)
  // The spaces that keep a backtick apart from the signs.
  const space = Number(
    node.name === "InlineCode" &&
      /^ .*[^ ].* $/s.test(state.sliceDoc(from, to)),
  )
  return [
    { from: node.from, to: from + space },
    { from: to - space, to: node.to },
  ]
}

/** Backticks for code: more than those in a row in its text. */
const ticksFor = (text: string, least: number) =>
  "`".repeat(
    Math.max(
      least,
      ...(text.match(/`+/g) ?? []).map(({ length }) => length + 1),
    ),
  )
/** What goes before the text of a part; after it, the same goes backwards. */
const openingFor = (sign: string, text: string) =>
  sign === "`" ? ticksFor(text, 1) + (/^`|`$/.test(text) ? " " : "") : sign
const closingFor = (opening: string) => [...opening].reverse().join("")

/** Keeps the same text selected, without the signs that are added around it. */
function changed(state: EditorState, range: SelectionRange, all: ChangeSpec[]) {
  const changes = state.changes(all)
  const from = changes.mapPos(range.from, 1)
  const to = range.empty ? from : changes.mapPos(range.to, -1)
  return {
    changes,
    range: EditorSelection.range(
      range.anchor > range.head ? to : from,
      range.anchor > range.head ? from : to,
    ),
  }
}

/** Signs around the selected text, or the word at the cursor, or without them again. */
const inline =
  (name: string, sign: string) =>
  (state: EditorState): TransactionSpec =>
    state.changeByRange((range) => {
      const own = around(state, range, name)
      if (own) return changed(state, range, signsOf(state, own))
      const { from, to } = (range.empty && state.wordAt(range.head)) || range
      if (from === to) {
        const start = from - sign.length
        // The same key again, before anything is typed.
        if (
          state.sliceDoc(Math.max(0, start), from + sign.length) ===
            sign + sign &&
          (start < 1 || state.sliceDoc(start - 1, start) !== sign[0])
        )
          return changed(state, range, [
            { from: start, to: from + sign.length },
          ])
        return {
          changes: { from, insert: sign + sign },
          range: EditorSelection.cursor(from + sign.length),
        }
      }
      // Each line by itself, because the signs do not reach over a block.
      const parts = linesOf(state, EditorSelection.range(from, to)).flatMap(
        (line) => {
          const start = Math.max(
            from,
            line.from + START.exec(line.text)![0].length,
          )
          const text = state.sliceDoc(
            start,
            Math.max(start, Math.min(to, line.to)),
          )
          if (!text.trim()) return []
          const at = start + text.search(/\S/)
          const part = EditorSelection.range(at, at + text.trim().length)
          return { part, node: around(state, part, name) }
        },
      )
      const remove = parts.every(({ node }) => node)
      return changed(
        state,
        range,
        parts.flatMap(({ part, node }) => {
          if (remove) return signsOf(state, node!)
          if (node) return []
          const opening = openingFor(sign, state.sliceDoc(part.from, part.to))
          return [
            { from: part.from, insert: opening },
            { from: part.to, insert: closingFor(opening) },
          ]
        }),
      )
    })

/** The start of each selected line, or without it when all have it. */
const block =
  (has: RegExp, start: (index: number) => string) =>
  (state: EditorState): TransactionSpec => {
    const changes: ChangeSpec[] = []
    for (const range of state.selection.ranges) {
      const all = linesOf(state, range)
      const lines = all.length > 1 ? all.filter(({ text }) => text.trim()) : all
      const parts = lines.map(({ from, text }) => {
        const [, before = "", sign = ""] = START.exec(text)!
        return { from: from + before.length, sign }
      })
      const remove = parts.every(({ sign }) => has.test(sign))
      parts.forEach(({ from, sign }, index) =>
        changes.push({
          from,
          to: from + sign.length,
          insert: remove ? "" : start(index),
        }),
      )
    }
    const set = state.changes(changes)
    return { changes: set, selection: state.selection.map(set, 1) }
  }

/** A heading of the next level: 1, 2, 3, and none. */
function heading(state: EditorState): TransactionSpec {
  const line = state.doc.lineAt(state.selection.main.from)
  const level = /^#*/.exec(START.exec(line.text)![2] ?? "")![0].length
  const next = level >= 3 ? 0 : level + 1
  // None of them counts as the same, because the level changes.
  return block(/(?!)/, () => (next ? `${"#".repeat(next)} ` : ""))(state)
}

function quote(state: EditorState): TransactionSpec {
  const lines = state.selection.ranges.flatMap((range) => linesOf(state, range))
  const remove = lines.every(({ text }) => text.startsWith(">"))
  const set = state.changes(
    lines.map(({ from, text }) =>
      remove
        ? { from, to: from + /^> ?/.exec(text)![0].length }
        : { from, insert: "> " },
    ),
  )
  return { changes: set, selection: state.selection.map(set, 1) }
}

/** Code in a line, or a block of code from several lines. */
function code(state: EditorState): TransactionSpec {
  const range = state.selection.main
  const fenced = around(state, range, "FencedCode")
  const { doc } = state
  if (fenced) {
    const first = doc.lineAt(fenced.from)
    const last = doc.lineAt(fenced.to)
    const closed =
      last.number > first.number && fenced.lastChild?.name === "CodeMark"
    const before = state.sliceDoc(first.from, fenced.from)
    // After the sign of an item, the code takes the place of its first line.
    const inItem = /[^\s>]/.test(before)
    const next = inItem && last.number > first.number ? first.number + 1 : 0
    const text = next
      ? doc.line(next).from +
        Math.min(before.length, /^[\s>]*/.exec(doc.line(next).text)![0].length)
      : inItem
        ? first.to
        : Math.min(first.to + 1, doc.length)
    const hasBody = last.number > first.number + 1
    return {
      changes: [
        { from: inItem ? fenced.from : first.from, to: text },
        ...(closed
          ? [
              {
                from: hasBody ? last.from - 1 : Math.max(text, last.from),
                to: last.to,
              },
            ]
          : []),
      ],
    }
  }
  const lines = linesOf(state, range)
  if (lines.length === 1) return inline("InlineCode", "`")(state)
  const { from } = lines[0]!
  const { to } = lines.at(-1)!
  const fence = ticksFor(state.sliceDoc(from, to), 3)
  return {
    changes: [
      { from, insert: `${fence}\n` },
      { from: to, insert: `\n${fence}` },
    ],
  }
}

/** Checks the selected tasks, or unchecks them when all are done. */
function check(state: EditorState): TransactionSpec {
  const boxes: { from: number; isDone: boolean }[] = []
  for (const range of state.selection.ranges) {
    const lines = linesOf(state, range)
    syntaxTree(state).iterate({
      from: lines[0]!.from,
      to: lines.at(-1)!.to,
      enter({ name, from }) {
        if (name === "TaskMarker")
          boxes.push({
            from: from + 1,
            isDone: state.sliceDoc(from + 1, from + 2) !== " ",
          })
      },
    })
  }
  const insert = boxes.every(({ isDone }) => isDone) ? " " : "x"
  return { changes: boxes.map(({ from }) => ({ from, to: from + 1, insert })) }
}

/** Selects the address, which is typed or pasted next. */
function link(state: EditorState): TransactionSpec {
  return state.changeByRange((range) => {
    const node = around(state, range, "Link")
    if (node) return changed(state, range, signsOf(state, node))
    const { from, to } = (range.empty && state.wordAt(range.head)) || range
    const text = state.sliceDoc(from, to) || "text"
    const at = from + text.length + 3
    return {
      changes: { from, to, insert: `[${text}](url)` },
      range: EditorSelection.range(at, at + 3),
    }
  })
}

/** What each button and key of the editor does. */
export const FORMATS = {
  heading,
  bold: inline("StrongEmphasis", "**"),
  italic: inline("Emphasis", "*"),
  strike: inline("Strikethrough", "~~"),
  code,
  link,
  bullets: block(/^[-*+]\s+$/, () => "- "),
  numbers: block(/^\d/, (index) => `${index + 1}. `),
  tasks: block(/\[/, () => "- [ ] "),
  quote,
  check,
}
export type Format = keyof typeof FORMATS
