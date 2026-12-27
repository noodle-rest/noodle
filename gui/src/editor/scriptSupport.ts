import type { CompletionSource } from "@codemirror/autocomplete"
import { EditorState, type Extension } from "@codemirror/state"
import type { ScriptPhase } from "../../../src/preRequestScript"
import type {
  ScriptCompletionContext,
  ScriptCompletionDetails,
} from "../../../src/ui/editor/scriptCompletion"
import { call } from "../backend/noodle"
import { callHelp } from "./callHelp"
import { explanation, type Row } from "./completionRow"
import { completionList } from "./variableSupport"

/** Completes a script with what noodle knows about its phase, and explains its calls. */
export const scriptSupport = (
  phase: ScriptPhase,
  context: ScriptCompletionContext,
): Extension => {
  // One source: CodeMirror drops the answers of a source that it no longer finds.
  const data = [{ autocomplete: completeScript(phase, context) }]
  return [
    EditorState.languageData.of(() => data),
    callHelp(async (source, cursor) => {
      if (!source.slice(0, cursor).includes("(")) return null
      const found = await call("scriptCall", { source, phase, cursor }).catch(
        () => null,
      )
      return (
        found && {
          start: found.start,
          name: found.prefix.replace(/\(.*$/s, ""),
          parameters: found.parameters.map((it) => it.replace(/:.*$/s, "")),
          active: found.activeParameter,
          params: found.params,
          example: found.example,
        }
      )
    }),
    completionList(document.body),
  ]
}

const completeScript =
  (phase: ScriptPhase, context: ScriptCompletionContext): CompletionSource =>
  async ({ state, pos, explicit, aborted }) => {
    const source = state.doc.toString()
    const items = await call("scriptCompletions", {
      source,
      phase,
      cursor: pos,
      context,
      explicit,
    }).catch(() => [])
    const [first] = items
    // Not null: CodeMirror would then not ask again for what was typed meanwhile.
    const nothing = { from: pos, options: [] }
    if (!first || aborted) return nothing
    const { start: from, end: to } = first
    // After a comma or a space, Enter would insert a name that nobody asked for.
    if (!explicit && from === pos && !/[."'`]$/.test(source.slice(0, pos)))
      return nothing
    // The details stay until the next ones are here, so that they do not flicker.
    let shownDetails: Node | undefined
    return {
      from,
      to,
      // noodle left out what does not have the typed letters, so fewer need a new list.
      validFor: (text) =>
        text.startsWith(source.slice(from, pos)) && /^[\w$]*$/.test(text),
      options: items
        .filter(({ start }) => start === from)
        .map((item) => {
          const { key, label, insert, kind = "value", parameters } = item
          return {
            label,
            apply: insert,
            kind,
            info: () => {
              const dom = document.createElement("div")
              const show = (details: ScriptCompletionDetails) => {
                const { description, params, example, signature } = details
                shownDetails = explanation({
                  name: label,
                  parameters,
                  description,
                  params,
                  // Its types, when nothing else explains it.
                  example: description || params ? example : signature,
                })
                dom.replaceChildren(shownDetails)
              }
              if (item.description) show(item)
              else {
                if (shownDetails) dom.append(shownDetails)
                void call("scriptCompletionDetails", {
                  source,
                  phase,
                  cursor: pos,
                  key,
                })
                  .catch(() => ({}))
                  .then((details) => dom.isConnected && show(details))
              }
              return dom
            },
            // The names of Noodle, before those of JavaScript.
            boost: item.description === undefined ? 0 : 1,
          } satisfies Row
        }),
    }
  }
