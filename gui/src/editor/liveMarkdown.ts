import { markdown, markdownLanguage } from "@codemirror/lang-markdown"
import { ensureSyntaxTree, syntaxTree } from "@codemirror/language"
import {
  Prec,
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
  type Range,
} from "@codemirror/state"
import {
  Decoration,
  EditorView,
  keymap,
  placeholder,
  WidgetType,
  type DecorationSet,
} from "@codemirror/view"
import type { SyntaxNode } from "@lezer/common"
import { FORMATS, inner, type Format } from "./markdownFormats"

// The text is untrusted: a link never opens, a picture never loads, and HTML stays text.

/** What has signs around its text. */
const INLINE: Record<string, string> = {
  Emphasis: "md-italic",
  StrongEmphasis: "md-bold",
  Strikethrough: "md-strike",
  InlineCode: "md-inline-code",
  Link: "md-link",
  Image: "md-link",
  Autolink: "md-link",
  Escape: "md-escape",
}

/** Without an address, [text] is only text. */
const isPlain = (node: SyntaxNode) =>
  /^(Link|Image)$/.test(node.name) &&
  !node.getChild("URL") &&
  !node.getChild("LinkLabel")

/** Adds the text of a table cell with its formats. */
function render(state: EditorState, node: SyntaxNode, into: HTMLElement) {
  const { from, to } =
    INLINE[node.name] && !isPlain(node)
      ? inner(node)
      : { from: node.from, to: node.to }
  let at = from
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.from < from || child.to > to || !INLINE[child.name]) continue
    into.append(state.sliceDoc(at, child.from))
    const element = document.createElement("span")
    element.className = INLINE[child.name]!
    render(state, child, element)
    into.append(element)
    at = child.to
  }
  into.append(state.sliceDoc(at, to))
}

/** The cells of a row; the tree leaves out the empty ones. */
function cellsOf(row: SyntaxNode) {
  const cells: (SyntaxNode | null)[] = [null]
  for (let child = row.firstChild; child; child = child.nextSibling)
    if (child.name === "TableCell") cells[cells.length - 1] = child
    else if (child.from > row.from && child.to < row.to) cells.push(null)
  return cells
}

class Table extends WidgetType {
  readonly text: string
  constructor(
    readonly state: EditorState,
    readonly node: SyntaxNode,
  ) {
    super()
    this.text = state.sliceDoc(node.from, node.to)
  }
  override eq(other: Table) {
    return other.text === this.text
  }
  override toDOM() {
    const box = document.createElement("div")
    box.className = "md-table"
    const table = box.appendChild(document.createElement("table"))
    const { state, node } = this
    const line = node.getChild("TableDelimiter")
    const sides = (line ? state.sliceDoc(line.from, line.to) : "")
      .trim()
      .replace(/^\||\|$/g, "")
      .split("|")
      .map((text) => text.trim())
    for (const row of [
      ...node.getChildren("TableHeader"),
      ...node.getChildren("TableRow"),
    ]) {
      const line = table.insertRow()
      cellsOf(row).forEach((cell, index) => {
        const element = document.createElement(
          row.name === "TableHeader" ? "th" : "td",
        )
        const side = sides[index] ?? ""
        if (side.endsWith(":"))
          element.style.textAlign = side.startsWith(":") ? "center" : "right"
        if (cell) render(state, cell, element)
        line.append(element)
      })
    }
    return box
  }
  // A click puts the cursor there, which shows the text of the table.
  override ignoreEvent() {
    return false
  }
}

class Bullet extends WidgetType {
  override eq() {
    return true
  }
  override toDOM() {
    const element = document.createElement("span")
    element.className = "md-bullet"
    return element
  }
}

class Checkbox extends WidgetType {
  constructor(readonly checked: boolean) {
    super()
  }
  override eq(other: Checkbox) {
    return other.checked === this.checked
  }
  override toDOM(view: EditorView) {
    const box = document.createElement("input")
    box.type = "checkbox"
    box.className = "md-task"
    box.checked = this.checked
    box.tabIndex = -1
    box.setAttribute("aria-label", "Done")
    // The cursor stays where it is.
    box.onmousedown = (event) => event.preventDefault()
    box.onchange = () => {
      const from = view.posAtDOM(box) + 1
      view.dispatch({
        changes: { from, to: from + 1, insert: box.checked ? "x" : " " },
      })
    }
    return box
  }
}

const hidden = Decoration.replace({})
const sign = Decoration.mark({ class: "md-sign" })
const bullet = Decoration.replace({ widget: new Bullet() })

const setFocused = StateEffect.define<boolean>()

interface Live {
  focused: boolean
  all: DecorationSet
  /** Signs that never show, which the cursor passes in one step. */
  fixed: DecorationSet
}

// shortcut: reads all of the text on each change, which is slow above about 1 MB;
// then only do it for the visible ranges.
function live(state: EditorState, focused: boolean): Live {
  const { doc, selection } = state
  const all: Range<Decoration>[] = []
  const fixed: Range<Decoration>[] = []
  /** Whether the cursor is there, so that the signs show. */
  const touched = (from: number, to: number) =>
    focused &&
    selection.ranges.some((range) => range.from <= to && range.to >= from)
  const add = (decoration: Decoration, from: number, to: number) => {
    if (from < to) all.push(decoration.range(from, to))
  }
  const addFixed = (decoration: Decoration, from: number, to: number) => {
    add(decoration, from, to)
    if (from < to) fixed.push(decoration.range(from, to))
  }
  const lines = (from: number, to: number, name: string) => {
    for (let at = from; at <= to;) {
      const line = doc.lineAt(at)
      all.push(Decoration.line({ class: name }).range(line.from))
      at = line.to + 1
    }
  }
  // Not the end of the line, which would join the next one.
  const spaceAfter = (at: number) =>
    at + Number(/[ \t]/.test(doc.sliceString(at, at + 1)))
  let depth = 0
  const tree = ensureSyntaxTree(state, doc.length, 100) ?? syntaxTree(state)
  tree.iterate({
    enter({ name, from, to, node }) {
      const level = /^(?:ATX|Setext)Heading(\d)$/.exec(name)?.[1]
      if (level) lines(from, to, `md-heading md-h${level}`)
      else if (INLINE[name] && !isPlain(node)) {
        const text = inner(node)
        const url = node.getChild("URL")
        const shown = text.from === text.to || touched(from, to) ? sign : hidden
        add(shown, from, text.from)
        add(
          Decoration.mark({
            class: INLINE[name],
            attributes: url
              ? { "data-tip": doc.sliceString(url.from, url.to) }
              : undefined,
          }),
          text.from,
          text.to,
        )
        add(shown, text.to, to)
      } else if (name === "URL" && !INLINE[node.parent!.name])
        add(Decoration.mark({ class: "md-link" }), from, to)
      else if (name === "HeaderMark") {
        const isStart = node.parent!.from === from && !node.prevSibling
        const isAtx = node.parent!.name.startsWith("ATX")
        const { parent } = node
        if (isAtx && isStart && !touched(parent!.from, parent!.to))
          add(hidden, from, spaceAfter(to))
        else add(sign, from, to)
      } else if (name === "Blockquote") lines(from, to, "md-quote")
      else if (name === "QuoteMark") {
        const line = doc.lineAt(from)
        add(touched(line.from, line.to) ? sign : hidden, from, spaceAfter(to))
      } else if (name === "FencedCode" || name === "CodeBlock")
        lines(from, to, "md-code")
      else if (name === "CodeMark" || name === "CodeInfo") {
        const block = node.parent!
        if (block.name === "FencedCode")
          add(touched(block.from, block.to) ? sign : hidden, from, to)
      } else if (name === "HorizontalRule") {
        if (touched(from, to)) return add(sign, from, to)
        lines(from, to, "md-rule")
        add(hidden, from, to)
      } else if (name === "ListItem") depth++
      else if (name === "ListMark") {
        const line = doc.lineAt(from)
        if (!doc.sliceString(line.from, from).trim()) {
          all.push(
            Decoration.line({
              class: "md-item",
              attributes: { style: `--depth: ${depth}` },
            }).range(line.from),
          )
          addFixed(hidden, line.from, from)
        }
        const end = spaceAfter(to)
        if (node.parent!.parent!.name === "OrderedList")
          add(Decoration.mark({ class: "md-number" }), from, to)
        // Not yet while only its sign is typed.
        else if (end > to)
          addFixed(node.parent!.getChild("Task") ? hidden : bullet, from, end)
      } else if (name === "TaskMarker") {
        const checked = /x/i.test(doc.sliceString(from, to))
        addFixed(
          Decoration.replace({ widget: new Checkbox(checked) }),
          from,
          spaceAfter(to),
        )
        if (checked)
          add(
            Decoration.mark({ class: "md-done" }),
            spaceAfter(to),
            node.parent!.to,
          )
      } else if (name === "Table") {
        const whole = doc.lineAt(from).from === from && doc.lineAt(to).to === to
        if (whole && !touched(from, to))
          all.push(
            Decoration.replace({
              widget: new Table(state, node),
              block: true,
            }).range(from, to),
          )
        else lines(from, to, "md-source")
        return false
      } else if (
        /^(HTMLBlock|HTMLTag|Comment|CommentBlock|LinkReference)$/.test(name)
      )
        add(sign, from, to)
    },
    leave({ name }) {
      if (name === "ListItem") depth--
    },
  })
  return {
    focused,
    all: Decoration.set(all, true),
    fixed: Decoration.set(fixed, true),
  }
}

const liveField = StateField.define<Live>({
  create: (state) => live(state, false),
  update(value, transaction) {
    const { state, startState, docChanged, selection, effects } = transaction
    let { focused } = value
    for (const effect of effects)
      if (effect.is(setFocused)) focused = effect.value
    return docChanged ||
      selection ||
      focused !== value.focused ||
      syntaxTree(state) !== syntaxTree(startState)
      ? live(state, focused)
      : value
  },
  provide: (field) => [
    EditorView.decorations.from(field, ({ all }) => all),
    EditorView.atomicRanges.of((view) => view.state.field(field).fixed),
  ],
})

export function format(view: EditorView, name: Format) {
  view.dispatch(FORMATS[name](view.state), {
    scrollIntoView: true,
    userEvent: "input.format",
  })
  view.focus()
  return true
}

/** Markdown that shows formatted, with its signs only at the cursor. */
export const liveMarkdown: Extension = [
  markdown({ base: markdownLanguage, completeHTMLTags: false }),
  Prec.high(
    keymap.of([
      { key: "Mod-b", run: (view) => format(view, "bold") },
      { key: "Mod-i", run: (view) => format(view, "italic") },
    ]),
  ),
  liveField,
  EditorView.focusChangeEffect.of((_, focused) => setFocused.of(focused)),
  EditorView.lineWrapping,
  EditorView.contentAttributes.of({ spellcheck: "true" }),
  placeholder("Write in Markdown: # heading, **bold**, - list"),
]
