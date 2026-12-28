import type { ActionName } from "./keys"
import type { Pane } from "./navigation"
import type { SettingsPage } from "../settings/pages"
import { isMac } from "../platform"

/** What has the focus in a pane: nothing, a selected row, or a text. Code can fold. */
export type FocusKind =
  | "none"
  | "row"
  | "text"
  | "code"
  | "description"
  | "search"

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
const ENTER = isMac ? "↵" : "Enter"

const hint = (action: ActionName, word: string): Hint => ({ action, word })
const fold: Hint = { key: FOLD_KEY, word: "fold" }

/**
 * The shortcuts in the footer. On the left is Save, and what the focused place
 * can do now; on the right, always in the same order, what works everywhere.
 */
export function footerHints(state: {
  /** Whether the environment editor is open. */
  environments?: boolean
  /** The open page of the settings. */
  settings?: SettingsPage
  /** Whether what is open has unsaved changes. */
  dirty?: boolean
  pane: Pane
  focus: FocusKind
  /** Whether a request is open. */
  request: boolean
  /** Whether a folder is open instead. */
  folder?: boolean
  /** Whether the request or the response hides the other one. */
  full?: boolean
  /** Whether a collection is open. */
  collection: boolean
  requestTab: string
  bodyType?: string
  /** Whether the response pane shows a text body. */
  responseText: boolean
  /** The body in the response pane, when it can be saved; an SVG is also a text. */
  file?: {
    complete: boolean
    copyError?: string
    saved: boolean
    isText?: boolean
  }
  /** The other way to show the body, when there is one. */
  otherView?: string
  /** The other way to write the text of the body, when there is one. */
  otherFormat?: string
  /** Whether the response shows as a list of messages or values. */
  list?: boolean
  /** Whether another tab of the response has something to copy. */
  otherTab?: boolean
  overlay: boolean
  jumping: boolean
}): { left: Hint[]; right: Hint[] } {
  if (state.overlay) return { left: [{ key: "Esc", word: "close" }], right: [] }
  if (state.jumping)
    return {
      left: [
        { key: "Type key", word: "to jump" },
        { key: "Esc", word: "dismiss" },
      ],
      right: [],
    }
  const { environments, dirty, pane } = state
  const general = [
    hint("help_toggle", "shortcuts"),
    hint("command_palette", "commands"),
  ]
  if (state.settings)
    return { left: settingsHints(state, state.settings), right: general }
  if (!state.collection) return { left: [], right: general }
  if (environments)
    return {
      left: [
        { ...hint("env_save", "save"), main: true },
        ...environmentHints(state),
        ...(dirty ? [hint("browse_revert_all", "discard")] : []),
      ],
      right: general,
    }
  const canExpand =
    state.request && (state.full || pane === "request" || pane === "response")
  return {
    left: [
      ...(dirty ? [{ ...hint("request_save", "save"), main: true }] : []),
      ...requestHints(state),
    ],
    right: [
      ...(canExpand
        ? [hint("pane_expand", state.full ? "show both" : "expand")]
        : []),
      ...general,
    ],
  }
}

type State = Parameters<typeof footerHints>[0]

const DESCRIPTION: Hint[] = [
  { key: "Enter", word: "new line" },
  { key: "Tab", word: "done" },
  { key: "Esc", word: "cancel" },
]

function settingsHints({ pane, focus }: State, page: SettingsPage): Hint[] {
  if (focus === "description") return DESCRIPTION
  if (focus === "code") return [fold]
  if (focus === "text")
    return [
      { key: ENTER, word: "save" },
      { key: "Esc", word: "cancel" },
    ]
  const close = hint("settings_open", "close settings")
  if (pane === "sidebar" || focus !== "row") return [close]
  if (page === "keyboard")
    return [
      { key: ENTER, word: "change" },
      hint("browse_delete", "reset"),
      close,
    ]
  if (page === "collections")
    return [
      { key: isMac ? "⌘↑↓" : "Ctrl+↑↓", word: "move" },
      hint("browse_delete", "remove"),
      close,
    ]
  return [
    { key: ENTER, word: "change" },
    ...(page === "certificates" ? [hint("browse_delete", "remove")] : []),
    close,
  ]
}

function environmentHints({ pane, focus }: State): Hint[] {
  const create = hint("env_new", "new")
  if (pane === "sidebar")
    return [create, hint("env_clone", "clone"), hint("env_delete", "delete")]
  if (pane === "url") return [create]
  if (focus !== "row") return []
  return [
    { key: "Space", word: "toggle" },
    hint("env_secret", "secret"),
    hint("env_reveal", "reveal"),
    hint("browse_delete", "revert"),
  ]
}

function requestHints(state: State): Hint[] {
  const { pane, focus, requestTab, bodyType } = state
  if (pane === "sidebar")
    return [
      hint("request_new", "new"),
      hint("folder_new", "new folder"),
      ...(state.request
        ? [hint("request_clone", "clone"), hint("request_delete", "delete")]
        : state.folder
          ? [hint("request_delete", "delete")]
          : []),
    ]
  // Send is on the button in the URL bar.
  if (pane === "url") return []
  if (pane === "response") {
    const open = { key: ENTER, word: "open" }
    const { file, otherView } = state
    if (state.otherTab) return [hint("response_copy_body", "copy")]
    if (focus === "row" && !state.responseText) return [open]
    const view = otherView ? [hint("response_body_view", otherView)] : []
    const save = [
      ...(file?.complete ? [hint("response_save_file", "save file")] : []),
      ...(file?.saved ? [hint("response_open_file", "open file")] : []),
    ]
    if (file && !state.responseText)
      return [
        ...view,
        ...save,
        ...(file.copyError
          ? []
          : [hint("response_copy_body", file.isText ? "copy" : "copy base64")]),
        hint("response_copy_metadata", "copy details"),
      ]
    if (!state.responseText) return []
    return [
      ...(focus === "search"
        ? [{ key: "Esc", word: "close filter" }]
        : [
            ...view,
            ...(state.otherFormat
              ? [hint("editor_format", state.otherFormat)]
              : []),
            ...(focus === "row" ? [open] : state.list ? [] : [fold]),
            hint("response_query", "filter"),
          ]),
      hint("response_copy_body", "copy"),
      ...save,
    ]
  }
  if (focus === "description") return DESCRIPTION
  if (focus === "code") return [fold]
  if (focus === "text") return []
  const revertAll = state.dirty ? [hint("browse_revert_all", "revert all")] : []
  if (requestTab === "Activity")
    return [
      ...(focus === "row" ? [{ key: ENTER, word: "open" }] : []),
      ...revertAll,
    ]
  const canToggle =
    /^(Headers|Params|Assert|Capture)$/.test(requestTab) ||
    (requestTab === "Body" && /^(urlencoded|multipart)$/.test(bodyType ?? ""))
  return [
    ...(focus === "row" && canToggle ? [{ key: "Space", word: "toggle" }] : []),
    ...(focus === "row" ? [hint("browse_delete", "revert")] : []),
    ...revertAll,
  ]
}
