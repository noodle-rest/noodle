import { currentCompletions } from "@codemirror/autocomplete"
import {
  StateEffect,
  StateField,
  Prec,
  type EditorState,
  type Extension,
} from "@codemirror/state"
import { EditorView, showTooltip, ViewPlugin } from "@codemirror/view"
import type { ScriptInstructions } from "../../../src/ui/editor/scriptCompletion"
import { parameterList, signature, text } from "./completionRow"

/** A call whose parentheses have the cursor. */
export type Call = ScriptInstructions & {
  /** Where its arguments start. */
  start: number
  name: string
  /** The names of the parameters, such as "options?". */
  parameters: string[]
  active: number
}

const show = StateEffect.define<Call | null>()
const close = StateEffect.define()

/** The call on the screen, and the start of the one that Escape closed. */
const shown = StateField.define<{ call: Call | null; closed?: number }>({
  create: () => ({ call: null }),
  update(value, { effects, docChanged, changes }) {
    for (const effect of effects) {
      if (effect.is(show)) value = { call: effect.value }
      if (effect.is(close)) value = { call: null, closed: value.call?.start }
    }
    if (!docChanged || !value.call) return value
    const start = changes.mapPos(value.call.start, -1)
    return start === value.call.start
      ? value
      : { call: { ...value.call, start } }
  },
  provide: (field) =>
    showTooltip.computeN([field], (state) => {
      const { call } = state.field(field)
      return call
        ? [
            {
              pos: call.start,
              above: true,
              create: () => ({ dom: node(call) }),
            },
          ]
        : []
    }),
})

/** Explains the parameters of a function while its arguments are typed. */
export const callHelp = (
  find: (
    source: string,
    cursor: number,
  ) => Call | null | Promise<Call | null | undefined>,
): Extension => [
  shown,
  ViewPlugin.define((view) => {
    let turn = 0
    const ask = async (state: EditorState) => {
      const asked = ++turn
      const { head, empty } = state.selection.main
      const found =
        view.hasFocus && empty ? await find(state.doc.toString(), head) : null
      await null // An update must end before the next one.
      if (asked !== turn) return
      const { call, closed } = view.state.field(shown)
      const next = found?.parameters.length ? found : null
      if (next && next.start === closed) return
      if (JSON.stringify(next) !== JSON.stringify(call) || closed !== undefined)
        view.dispatch({ effects: show.of(next) })
    }
    return {
      update({ docChanged, selectionSet, focusChanged, state }) {
        if (docChanged || selectionSet || focusChanged) void ask(state)
      },
      destroy: () => void turn++,
    }
  }),
  // Not a key of the keymap: there, the completion takes Escape also without a list.
  Prec.highest(
    EditorView.domEventHandlers({
      keydown({ key }, view) {
        const { state } = view
        if (key !== "Escape" || !state.field(shown).call) return false
        if (currentCompletions(state).length) return false
        view.dispatch({ effects: close.of(null) })
        return true
      },
    }),
  ),
]

function node({ name, parameters, active, params = [], example }: Call) {
  const dom = document.createElement("div")
  dom.className = "call"
  dom.role = "tooltip"
  dom.append(signature(name, parameters, active))
  const current = parameters[active]?.replace(/^\.{3}|\?$/g, "")
  const own = params.filter(({ name }) => name.split(".")[0] === current)
  if (own.length) dom.append(parameterList(own))
  if (example) dom.append(text("code", example))
  return dom
}
