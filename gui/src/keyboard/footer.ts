import { FORMAT_KEYS, keyLabel, type ActionName } from "./keys"
import type { Pane } from "./navigation"
import type { RunnerTab } from "../runner/useRunner"
import type { CollectionTab } from "../settings/pages"
import { isMac } from "../platform"

/** What has the focus in a pane: nothing, a selected row, or a text. Code can fold. */
export type FocusKind =
  | "none"
  | "row"
  | "certificate"
  | "cookie"
  | "text"
  | "code"
  | "markdown"
  | "description"
  | "search"

export interface Hint {
  /** The action that it runs and whose key it shows. */
  action?: ActionName
  /** A key that is always the same. */
  key?: string
  word: string
  /** It only says what to do, so a click does nothing. */
  note?: boolean
  /** Whether it is the main action, drawn as a badge. */
  main?: boolean
}

export const FOLD_KEY = isMac ? "⌃G" : "Ctrl+G"
export const SELECT_ALL_KEY = keyLabel("ctrl+a")
/** Alt-Enter in defineMissing(). */
export const DEFINE_KEY = keyLabel("alt+return")
const ENTER = isMac ? "↵" : "Enter"

const hint = (action: ActionName, word: string): Hint => ({ action, word })
const NAMES: Record<string, string> = {
  "↵": "Enter",
  Enter: "Enter",
  Space: " ",
  Esc: "Escape",
  Tab: "Tab",
}
/** The press of a key that is always the same, by its label. */
export const keyPress = (label: string) => ({
  key: NAMES[label] ?? NAMES[label.at(-1)!] ?? label.at(-1)!.toLowerCase(),
  altKey: /⌥|Alt/.test(label),
  ctrlKey: /⌃|Ctrl/.test(label),
  metaKey: label.includes("⌘"),
})

const close: Hint = { key: "Esc", word: "close" }
const deleteHint = hint("request_delete", "delete")
const fold: Hint = { key: FOLD_KEY, word: "fold" }

/**
 * The shortcuts in the footer. On the left is Save, and what the focused place
 * can do now; on the right, always in the same order, what works everywhere.
 */
export function footerHints(state: {
  /** Whether the environment editor is open. */
  environments?: boolean
  /** The open tab of the settings of the collection. */
  settings?: CollectionTab
  /** The runner: its tab, whether it has results, and whether one of them shows beside them. */
  runner?: {
    tab: RunnerTab
    hasRun: boolean
    open: boolean
    /** Whether the open result shows failures. */
    failed?: boolean
  }
  /** Whether what is open has unsaved changes. */
  dirty?: boolean
  pane: Pane
  focus: FocusKind
  /** Whether a request is open. */
  request: boolean
  /** Whether a folder is open instead. */
  folder?: boolean
  /** A file with a problem that is open instead. */
  repair?: { canDelete: boolean }
  /** Whether nothing is open, and the page offers to open a collection. */
  start?: boolean
  /** Whether the request or the response hides the other one. */
  full?: boolean
  /** Whether a collection is open. */
  collection: boolean
  requestTab: string
  /** Whether the YAML or the documentation has the place of the tabs. */
  view?: boolean
  /** Whether that is what Git says, which is only for reading. */
  changes?: boolean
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
  /** What Enter does with the long value at the cursor, or "row" for the selected row. */
  atValue?: "show all" | "hide" | "row"
  /** Whether a check can use the value at the cursor of the response. */
  canCheck?: boolean
  /** In the Timeline, how many of its entries are selected. */
  picked?: number
  /** The variable at the cursor, when it has no value. */
  missing?: string
  /** What the open tab of a script has: the file with it, and an order. */
  script?: { file: boolean; order: boolean }
  /** Whether the Activity tab has something to export. */
  activity?: boolean
  /** Whether another tab of the response has something to copy. */
  otherTab?: boolean
  overlay: boolean
  jumping: boolean
}): { left: Hint[]; right: Hint[] } {
  if (state.overlay) return { left: [close], right: [] }
  if (state.jumping)
    return {
      left: [
        { key: "Type key", word: "to jump", note: true },
        { key: "Esc", word: "dismiss" },
      ],
      right: [],
    }
  const { environments, dirty, pane } = state
  const general = [
    hint("help_toggle", "shortcuts"),
    hint("command_palette", "commands"),
  ]
  if (state.start)
    return {
      left: [
        { key: "↑↓", word: "move", note: true },
        { key: ENTER, word: "choose" },
      ],
      right: general,
    }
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
      ...(state.missing
        ? [{ key: DEFINE_KEY, word: `set ${state.missing}` }]
        : []),
      ...(state.settings && pane === "request"
        ? settingsHints(state)
        : state.runner && pane !== "sidebar"
          ? runnerHints(state.runner, state)
          : state.repair && pane === "request"
            ? [fold, ...(state.repair.canDelete ? [deleteHint] : [])]
            : requestHints(state)),
      ...(state.view && pane === "request" ? [close] : []),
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

const MARKDOWN: Hint[] = [
  { key: keyLabel(FORMAT_KEYS.bold), word: "bold" },
  { key: keyLabel(FORMAT_KEYS.italic), word: "italic" },
]

const valueHints = ({ atValue }: State): Hint[] =>
  atValue
    ? [
        ...(atValue === "row" ? [] : [{ key: ENTER, word: atValue }]),
        hint("response_value_copy", "copy value"),
        hint("response_value_save", "save value"),
      ]
    : []

const scriptHints = ({ script }: State): Hint[] => [
  ...(script?.file ? [hint("script_open_external", "open in editor")] : []),
  ...(script?.order ? [hint("script_execution_order", "order")] : []),
]

function settingsHints(state: State): Hint[] {
  const { focus } = state
  if (focus === "description") return DESCRIPTION
  if (focus === "code") return [fold]
  if (focus === "markdown") return MARKDOWN
  if (focus === "text")
    return [
      { key: ENTER, word: "save" },
      { key: "Esc", word: "cancel" },
    ]
  if (focus === "search") return [{ key: "Esc", word: "close filter" }]
  if (focus === "row")
    return [{ key: ENTER, word: "change" }, ...scriptHints(state), close]
  if (focus === "cookie")
    return [
      hint("cookie_new", "new"),
      hint("response_query", "filter"),
      { key: ENTER, word: "edit" },
      hint("cookie_delete_domain", "delete"),
      close,
    ]
  if (focus !== "certificate") return [...scriptHints(state), close]
  return [
    { key: ENTER, word: "edit" },
    { key: "Space", word: "on or off" },
    hint("browse_delete", "remove"),
    close,
  ]
}

function runnerHints(
  { tab, hasRun, open, failed }: NonNullable<State["runner"]>,
  state: State,
): Hint[] {
  const { pane, focus } = state
  const filter = hint("response_query", "filter")
  if (pane === "url") return []
  if (tab === "Options") {
    if (focus === "text") return []
    return [...(focus === "row" ? [{ key: ENTER, word: "change" }] : []), close]
  }
  if (tab === "Results" && !hasRun) return [close]
  if (tab === "Requests")
    return [
      { key: "Space", word: "select" },
      { key: SELECT_ALL_KEY, word: "select all" },
      filter,
      close,
    ]
  if (open)
    return [
      ...(pane === "response" ? valueHints(state) : []),
      close,
      { key: "O", word: failed ? "open failure" : "open request" },
      filter,
    ]
  return [{ key: ENTER, word: "open" }, filter, close]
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
        ? [hint("request_clone", "clone"), deleteHint]
        : state.folder || state.repair?.canDelete
          ? [deleteHint]
          : []),
    ]
  // Send is on the button in the URL bar.
  if (pane === "url") return []
  if (pane === "response") {
    const open = { key: ENTER, word: "open" }
    const { file, otherView } = state
    if (state.otherTab)
      return [
        ...(focus === "row" ? [open] : []),
        hint("response_copy_body", "copy"),
      ]
    if (focus === "row" && state.picked !== undefined)
      return [
        { key: "Space", word: "select" },
        ...(state.picked === 2 ? [{ key: "C", word: "compare" }] : []),
        open,
      ]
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
            ...(state.canCheck ? [{ key: "A", word: "check value" }] : []),
            ...valueHints(state),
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
  if (state.changes) return []
  if (focus === "description") return DESCRIPTION
  if (focus === "code") return [fold, ...scriptHints(state)]
  if (focus === "markdown") return MARKDOWN
  if (focus === "text") return scriptHints(state)
  const revertAll = state.dirty ? [hint("browse_revert_all", "revert all")] : []
  if (requestTab === "Activity")
    return [
      ...(focus === "row" ? [{ key: ENTER, word: "open" }] : []),
      ...(state.activity ? [hint("activity_export", "export CSV")] : []),
      ...revertAll,
    ]
  const canToggle =
    /^(Headers|Params|Assert|Capture)$/.test(requestTab) ||
    (requestTab === "Body" && /^(urlencoded|multipart)$/.test(bodyType ?? ""))
  return [
    ...(focus === "row" && canToggle ? [{ key: "Space", word: "toggle" }] : []),
    ...(focus === "row" ? [hint("browse_delete", "revert")] : []),
    ...scriptHints(state),
    ...revertAll,
  ]
}
