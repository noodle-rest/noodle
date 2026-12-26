import type { ActionName } from "./keys"
import type { Pane } from "./navigation"
import { isMac } from "../platform"

/** What has the focus in a pane: nothing, a selected row, or a text. */
export type FocusKind = "none" | "row" | "text" | "description" | "search"

export interface Hint {
  /** The action that it runs and whose key it shows. */
  action?: ActionName
  /** A key that is always the same. */
  key?: string
  word: string
  /** Whether it is the main action, drawn as a badge. */
  main?: boolean
}

export const FOLD_KEY = isMac ? "⌃G" : "Ctrl+G"

const hint = (action: ActionName, word: string): Hint => ({ action, word })
const fold: Hint = { key: FOLD_KEY, word: "fold" }
const expand = hint("pane_expand", "expand")
const save = hint("request_save", "save")
const commands = hint("command_palette", "commands")

/**
 * The shortcuts in the footer, in the places of the terminal app:
 * getFooterHints in keybindingHints.ts, laid out by StatusBar.tsx.
 */
export function footerHints(state: {
  /** Whether the environment editor is open. */
  environments?: boolean
  /** Whether the open environment has unsaved changes. */
  dirty?: boolean
  pane: Pane
  focus: FocusKind
  /** Whether a collection is open. */
  collection: boolean
  requestTab: string
  bodyType?: string
  /** Whether the response pane shows a text body. */
  responseText: boolean
  overlay: boolean
  jumping: boolean
}): { left: Hint[]; right: Hint[] } {
  const { pane, focus, requestTab, bodyType } = state
  if (state.overlay) return { left: [{ key: "Esc", word: "close" }], right: [] }
  if (state.jumping)
    return {
      left: [
        { key: "Type key", word: "to jump" },
        { key: "Esc", word: "dismiss" },
      ],
      right: [],
    }
  if (!state.collection) return { left: [commands], right: [] }

  if (state.environments) {
    const create = hint("env_new", "new")
    // On the right in every pane, unlike in the terminal app.
    const right = [
      ...(state.dirty ? [hint("browse_revert_all", "discard")] : []),
      { ...hint("env_save", "save"), main: true },
    ]
    if (pane === "sidebar")
      return {
        left: [
          create,
          hint("env_clone", "clone"),
          hint("env_delete", "delete"),
        ],
        right,
      }
    if (pane === "url") return { left: [create], right }
    if (focus !== "row") return { left: [], right }
    return {
      left: [
        { key: "Space", word: "toggle" },
        hint("env_secret", "secret"),
        hint("env_reveal", "reveal"),
        hint("browse_delete", "revert"),
      ],
      right,
    }
  }

  // Send is on the button in the URL bar.
  if (pane === "sidebar")
    return {
      left: [
        hint("request_new", "new"),
        hint("folder_new", "new folder"),
        hint("request_clone", "clone"),
        hint("request_delete", "delete"),
        save,
      ],
      right: [],
    }
  if (pane === "url") return { left: [save], right: [] }
  if (pane === "request" && focus === "description")
    return {
      left: [
        { key: "Enter", word: "new line" },
        { key: "Tab", word: "done" },
        { key: "Esc", word: "cancel" },
      ],
      right: [],
    }

  const own: Hint[] = []
  if (pane === "response") {
    if (state.responseText)
      own.push(
        ...(focus === "search"
          ? [{ key: "Esc", word: "close filter" }]
          : [fold, hint("response_query", "filter")]),
        hint("response_copy_body", "copy"),
      )
  } else if (focus === "none") own.push(save)
  else if (focus === "row") {
    const revert = hint("browse_delete", "revert")
    const revertAll = hint("browse_revert_all", "revert all")
    const canToggle =
      requestTab === "Headers" ||
      requestTab === "Params" ||
      (requestTab === "Body" &&
        (bodyType === "urlencoded" || bodyType === "multipart"))
    if (canToggle)
      own.push({ key: "Space", word: "toggle" }, revert, save, revertAll)
    else own.push(revert, revertAll, save)
  } else if (requestTab === "Body" && /^(json|xml)$/.test(bodyType ?? "json"))
    own.push(fold)
  return { left: [expand, ...own, commands], right: [] }
}
