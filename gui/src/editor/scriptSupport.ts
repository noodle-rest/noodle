import type { CompletionSource } from "@codemirror/autocomplete"
import type { ScriptPhase } from "../../../src/preRequestScript"
import type { ScriptCompletionContext } from "../../../src/ui/editor/scriptCompletion"
import { call } from "../backend/noodle"

/** Completes a script with what noodle knows about its phase. */
export const completeScript =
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
    if (!first || aborted) return null
    const { start: from, end: to } = first
    return {
      from,
      to,
      validFor: /^[\w$]*$/,
      options: items
        .filter(({ start }) => start === from)
        .map(({ label, insert, signature, description }) => ({
          label,
          apply: insert,
          info:
            [signature, description].filter(Boolean).join("\n") || undefined,
          // The names of Noodle, before those of JavaScript.
          boost: description === undefined ? 0 : 1,
        })),
    }
  }
