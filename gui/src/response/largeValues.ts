import {
  Facet,
  Prec,
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
  type Text,
} from "@codemirror/state"
import {
  Decoration,
  EditorView,
  keymap,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
} from "@codemirror/view"
import {
  hideLargeJsonStrings,
  type LargeValue,
} from "../../../src/ui/largeValue"
import { spaced } from "./units"
import { VALUE_BUTTONS, type AtValue, type ValueActions } from "./valueActions"

interface Found {
  from: number
  to: number
  large: LargeValue
}

/** The long strings of a JSON text, with their quotes. */
export function findLarge(text: string): Found[] {
  let hidden = 0
  return hideLargeJsonStrings(text).values.map(
    ({ start, end, token, large }) => {
      const from = start + hidden
      hidden += token.length - (end - start)
      return { from, to: from + token.length, large }
    },
  )
}

/** The one at the cursor, or else the first one in its line. */
export function atCursor(found: Found[], doc: Text, head: number) {
  if (!found.length) return
  const line = doc.lineAt(head)
  return (
    found.find(({ from, to }) => from <= head && head <= to) ??
    found.find(({ from }) => from >= line.from && from <= line.to)
  )
}

// Drawn here: the page must not load images, also not from its styles.
const ICONS = {
  copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2"/>',
  save: '<path d="M12 15V3"/><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/>',
  done: '<path d="M20 6 9 17l-5-5"/>',
}
const draw = (button: HTMLElement, icon: keyof typeof ICONS) => {
  button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[icon]}</svg>`
}
/** How long a button says that it is done. */
const DONE_MS = 2000

/** The place of a long value: what it is, and its buttons while the pointer is on it. */
class Chip extends WidgetType {
  constructor(
    readonly large: LargeValue,
    readonly isShown: boolean,
    readonly isCurrent: boolean,
    readonly actions: ValueActions,
  ) {
    super()
  }
  override eq(other: Chip) {
    return (
      other.isShown === this.isShown &&
      other.isCurrent === this.isCurrent &&
      other.large.value === this.large.value
    )
  }
  /** The keys click the buttons of the value at the cursor. */
  mark(dom: HTMLElement) {
    dom.classList.toggle("shown", this.isShown)
    const [chip, ...buttons] = dom.querySelectorAll("button")
    chip!.ariaExpanded = String(this.isShown)
    for (const [index, button] of buttons.entries())
      if (this.isCurrent) button.dataset.action = VALUE_BUTTONS[index]![1]
      else delete button.dataset.action
  }
  override toDOM(view: EditorView) {
    const dom = document.createElement("span")
    dom.className = "large-value"
    const add = (className: string, onClick: () => void) => {
      const button = document.createElement("button")
      button.type = "button"
      button.className = className
      button.tabIndex = -1
      // The text keeps the focus, because the keys work in it.
      button.onmousedown = (event) => event.preventDefault()
      button.onclick = () => {
        const anchor = view.posAtDOM(dom)
        view.focus()
        view.dispatch({ selection: { anchor } })
        onClick()
      }
      dom.append(button)
      return button
    }
    add("large", () => toggleLarge(view)).textContent = spaced(
      this.large.placeholder,
    )
    for (const [what, action, label, done] of VALUE_BUTTONS) {
      const say = (text: string, icon: keyof typeof ICONS) => {
        button.ariaLabel = text
        button.dataset.tip =
          text === label ? this.actions.withKey(label, action) : text
        draw(button, icon)
      }
      const button = add("value-action", () => {
        void this.actions[what](this.large).then((isDone) => {
          if (!isDone) return
          say(done, "done")
          setTimeout(() => say(label, what), DONE_MS)
        })
      })
      say(label, what)
    }
    this.mark(dom)
    return dom
  }
  override updateDOM(dom: HTMLElement, _: EditorView, from: this) {
    if (from.large.value !== this.large.value) return false
    this.mark(dom)
    return true
  }
  override ignoreEvent() {
    return true
  }
}

const actionsOf = Facet.define<ValueActions, ValueActions>({
  combine: ([actions]) => actions!,
})
const toggle = StateEffect.define<string>()

interface Shown {
  found: Found[]
  /** The values whose text shows. */
  open: ReadonlySet<string>
  current?: Found
  marks: DecorationSet
}

function show(
  state: Pick<EditorState, "facet" | "doc" | "selection">,
  found: Found[],
  open: ReadonlySet<string>,
): Shown {
  const current = atCursor(found, state.doc, state.selection.main.head)
  const marks = found.map(({ from, to, large }) => {
    const isOpen = open.has(large.value)
    const widget = new Chip(
      large,
      isOpen,
      current?.from === from,
      state.facet(actionsOf),
    )
    return isOpen
      ? Decoration.widget({ widget, side: -1 }).range(from)
      : Decoration.replace({ widget }).range(from, to)
  })
  return { found, open, current, marks: Decoration.set(marks) }
}

const shown = StateField.define<Shown>({
  create: (state) => show(state, findLarge(state.doc.toString()), new Set()),
  update(before, { docChanged, selection, effects, state }) {
    let { open } = before
    for (const effect of effects)
      if (effect.is(toggle)) {
        const next = new Set(open)
        if (!next.delete(effect.value)) next.add(effect.value)
        open = next
      }
    if (!docChanged && !selection && open === before.open) return before
    if (!docChanged && !before.found.length) return before
    return show(
      state,
      docChanged ? findLarge(state.doc.toString()) : before.found,
      open,
    )
  },
  provide: (field) => [
    EditorView.decorations.from(field, ({ marks }) => marks),
    // The arrows step over what is hidden.
    EditorView.atomicRanges.of((view) => view.state.field(field).marks),
  ],
})

/** Shows or hides the value at the cursor. */
function toggleLarge(view: EditorView) {
  const { current } = view.state.field(shown)
  if (!current) return false
  view.dispatch({
    effects: toggle.of(current.large.value),
    // Not inside the text that hides now.
    selection: { anchor: current.from },
  })
  return true
}

const tellFooter = ViewPlugin.define((view) => {
  const actions = view.state.facet(actionsOf)
  let last: AtValue | undefined
  const tell = () => {
    const { current, open } = view.state.field(shown)
    const at = current && (open.has(current.large.value) ? "hide" : "show all")
    if (at === last) return
    last = at
    actions.atValue(at)
  }
  tell()
  return {
    update: tell,
    destroy: () => {
      if (last) actions.atValue(undefined)
    },
  }
})

/**
 * Shows what a very long string of JSON is in its place. The text of the editor stays
 * complete, so that a search and a copy of the selection have it.
 */
export const largeValues = (actions: ValueActions): Extension => [
  actionsOf.of(actions),
  shown,
  tellFooter,
  Prec.high(keymap.of([{ key: "Enter", run: toggleLarge }])),
]
