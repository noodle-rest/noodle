import type { KeybindName, KeybindOverrides } from "../../../src/ui/keybind"
import { isMac } from "../platform"

/**
 * The actions with a shortcut, by their name in keybinds.yml. Ctrl is ⌘ on a Mac.
 * The keys are those of the terminal app.
 */
export const ACTIONS = {
  // First, because in the jar they go before the actions with the same key.
  cookie_jar_open: ["Cookies", "Open the cookie jar"],
  cookie_new: ["Cookies", "New cookie", "ctrl+n"],
  cookie_edit: ["Cookies", "Edit cookie", "ctrl+e"],
  cookie_copy: ["Cookies", "Copy as name=value", "ctrl+alt+b"],
  cookie_delete_domain: ["Cookies", "Delete cookie", "ctrl+d"],
  cookie_delete: ["Cookies", "Delete the cookies of the domain", "ctrl+w"],
  cookie_clear: ["Cookies", "Clear the cookie jar", "ctrl+alt+w"],
  command_palette: ["General", "Commands", "ctrl+p"],
  request_find: ["General", "Find request", "ctrl+f"],
  collection_switcher: ["General", "Switch collection", "ctrl+o"],
  env_picker: ["General", "Switch environment", "e"],
  env_cycle: ["General", "Next environment", "ctrl+u"],
  theme_picker: ["General", "Change theme", "ctrl+t"],
  settings_open: ["General", "Settings", "f4"],
  collection_settings_open: ["General", "Collection settings", "f6"],
  runner_open: ["General", "Run the collection", "f5"],
  help_toggle: ["General", "Keyboard shortcuts", "f1"],
  request_send: [
    "Request",
    "Send or run, or cancel while it runs",
    "ctrl+return",
  ],
  request_save: ["Request", "Save", "ctrl+s"],
  request_new: ["Request", "New request", "ctrl+n"],
  folder_new: ["Request", "New folder", "ctrl+alt+n"],
  request_edit_overlay: ["Request", "Edit request", "ctrl+e"],
  request_edit_yaml: ["Request", "Edit YAML, or the form again", "ctrl+alt+e"],
  request_clone: ["Request", "Duplicate", "ctrl+k"],
  request_delete: ["Request", "Delete", "ctrl+w"],
  editor_format: [
    "Request",
    "Format JSON body or script; response: raw or formatted",
    "ctrl+alt+f",
  ],
  response_copy_body: ["Request", "Copy the open response tab", "ctrl+alt+b"],
  response_body_view: [
    "Request",
    "Response: source, or visual, list, or preview",
    "m",
  ],
  response_save_file: ["Request", "Save the response file", "ctrl+alt+s"],
  response_open_file: ["Request", "Open the saved response", "ctrl+alt+o"],
  response_copy_metadata: ["Request", "Copy response details", "ctrl+alt+d"],
  response_value_copy: ["Request", "Copy the long value", "ctrl+alt+y"],
  response_value_save: ["Request", "Save the long value", "ctrl+alt+v"],
  response_query: [
    "Request",
    "Filter the response, the cookies, or a run",
    "/",
  ],
  script_open_external: [
    "Request",
    "Open the file of the script in an editor",
    "ctrl+alt+x",
  ],
  script_execution_order: [
    "Request",
    "Go to the order of the scripts",
    "ctrl+alt+r",
  ],
  activity_export: ["Request", "Export the activity of the folder", "x"],
  browse_delete: ["Request", "Remove or restore the row", "ctrl+d"],
  browse_toggle_form_type: ["Request", "Form row: text or file", "ctrl+t"],
  browse_revert_all: ["Request", "Discard changes", "ctrl+r"],
  global_undo_all: ["Request", "Discard all changes", "ctrl+z"],
  env_editor: ["Environments", "Edit environments", "f3"],
  env_save: ["Environments", "Save", "ctrl+s"],
  env_new: ["Environments", "New environment", "ctrl+n"],
  env_clone: ["Environments", "Duplicate", "ctrl+k"],
  env_delete: ["Environments", "Delete", "ctrl+w"],
  env_secret: ["Environments", "Variable: plain or secret", "s"],
  env_reveal: ["Environments", "Show or hide the secret", "r"],
  sidebar_toggle: ["View", "Show or hide the sidebar", "ctrl+b"],
  pane_expand: ["View", "Expand the active pane", "f2"],
  layout_toggle: ["View", "Change layout", "ctrl+l"],
  jump_mode: ["Navigation", "Jump to a letter on the screen", "g"],
} satisfies Partial<Record<KeybindName, [string, string, ...string[]]>>

/** Always the same, also while something is open over the page: the keys of a browser. */
export const FONT_SIZE_KEYS: Record<string, number> = {
  "ctrl++": 1,
  "ctrl+=": 1,
  "ctrl+-": -1,
}
/** Only in a text of Markdown, where they go before the actions with the same key. */
export const FORMAT_KEYS = { bold: "ctrl+b", italic: "ctrl+i" }

export type ActionName = keyof typeof ACTIONS
export type Keys = Record<ActionName, string[]>
export const actionNames = Object.keys(ACTIONS) as ActionName[]
// In this order, the columns of the shortcuts get about the same height.
export const ACTION_GROUPS = [
  "General",
  "Environments",
  "Request",
  "Cookies",
  "View",
  "Navigation",
]

const MODIFIERS: Record<string, string> = {
  ctrl: "ctrl",
  control: "ctrl",
  alt: "alt",
  option: "alt",
  meta: "alt",
  shift: "shift",
}
const isFunctionKey = (key: string) => /^f\d+$/.test(key)

/** The binding with its modifiers in one order, or null when the app cannot use it. */
export function usableKey(binding: string): string | null {
  const parts = binding.toLowerCase().split("+")
  const key = parts.pop()!
  const modifiers = new Set(parts.map((part) => MODIFIERS[part]))
  if (!/^\S+$/.test(key) || modifiers.has(undefined!)) return null
  // Alone, keys such as Tab and Enter already work the controls of the page.
  if (
    key.length > 1 &&
    !isFunctionKey(key) &&
    !/ctrl|alt/.test([...modifiers].join())
  )
    return null
  return [
    ...["ctrl", "alt", "shift"].filter((name) => modifiers.has(name)),
    key,
  ].join("+")
}

/** The editor of environments, the cookie jar, and the requests are never open together. */
function areApart(one: ActionName, other: ActionName) {
  // The filter works in the jar too.
  if ([one, other].includes("response_query"))
    return [one, other].some((name) => ACTIONS[name][0] === "Environments")
  const areas = ["Request", "Environments", "Cookies"]
  const [a] = ACTIONS[one]
  const [b] = ACTIONS[other]
  return a !== b && areas.includes(a) && areas.includes(b)
}

/** The action of this app that would lose its key to another one. */
export const actionWithKey = (key: string, name: ActionName, keys: Keys) =>
  actionNames.find(
    (other) =>
      other !== name && keys[other].includes(key) && !areApart(name, other),
  )

/** The keys of each action: changed ones win, and free their key for no other action. */
export function appKeys(changed: KeybindOverrides): Keys {
  const own = actionNames.flatMap((name) => {
    const key = changed[name]
    const usable = key ? usableKey(key) : key === "" ? "" : null
    return usable === null ? [] : [[name, usable] as const]
  })
  const changedKeys = new Map<ActionName, string>(own)
  const isTaken = (key: string, name: ActionName) =>
    own.some(([other, used]) => used === key && !areApart(name, other))
  return Object.fromEntries(
    actionNames.map((name) => {
      const key = changedKeys.get(name)
      if (key !== undefined) return [name, key ? [key] : []]
      const [, , ...keys] = ACTIONS[name] as string[]
      return [name, keys.filter((key) => !isTaken(key, name))]
    }),
  ) as Keys
}

/** ⌘W closes the window and ⌥⌘D hides the Dock, so on a Mac these are the real Control. */
const CONTROL_ONLY: Record<string, string> = {
  "ctrl+w": "⌃W",
  "ctrl+alt+d": "⌃⌥D",
}

const EVENT_KEYS: Record<string, string> = {
  Enter: "return",
  " ": "space",
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
}

type KeyPress = Pick<
  KeyboardEvent,
  "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey"
>

/** The binding for a key press, or null when it is meant for the focused text. */
export function pressedKey(
  event: KeyPress,
  typing: boolean,
  mac = isMac,
): string | null {
  const { code, ctrlKey, metaKey, altKey, shiftKey } = event
  if (metaKey && !mac) return null
  const command = ctrlKey || metaKey
  // Option, Shift, and other alphabets change the character, so letters and
  // digits go by "code" then. Shift only makes a letter a capital, and alone it
  // types a symbol: "/" is Shift+7 on many keyboards.
  const changed =
    altKey ||
    event.key > "~" ||
    (shiftKey && command && !/^[a-z]$/i.test(event.key))
  const key =
    changed && /^(Key|Digit)/.test(code)
      ? code.slice(-1).toLowerCase()
      : (EVENT_KEYS[event.key] ?? event.key.toLowerCase())
  if (typing && !isFunctionKey(key)) {
    if (!command) return null
    if (/^[acvxz]$/.test(key) && !altKey) return null
    // On a Mac, Control with a letter moves the cursor, but not with these.
    if (mac && !metaKey && key.length === 1 && !/^[sw]$/.test(key)) return null
  }
  const shift = shiftKey && (key.length > 1 || /[a-z0-9]/.test(key))
  const pressed = [
    ...(command ? ["ctrl"] : []),
    ...(altKey ? ["alt"] : []),
    ...(shift ? ["shift"] : []),
    key,
  ].join("+")
  return metaKey && pressed in CONTROL_ONLY ? null : pressed
}

/**
 * "shift+1" for a key that types "!" on one keyboard and another symbol on the
 * next, for who chose that key in keybinds.yml.
 */
export const shiftedDigit = (event: KeyPress): string | null =>
  event.shiftKey &&
  !event.ctrlKey &&
  !event.metaKey &&
  !event.altKey &&
  /^Digit/.test(event.code)
    ? `shift+${event.code.slice(-1)}`
    : null

const KEY_LABELS: Record<string, string> = {
  return: "↵",
  up: "↑",
  down: "↓",
  left: "←",
  right: "→",
}
const MAC_LABELS: Record<string, string> = { ctrl: "⌘", alt: "⌥", shift: "⇧" }

/** "ctrl+alt+n" as the platform writes it: "⌥⌘N" or "Ctrl+Alt+N". */
export function keyLabel(binding: string, mac = isMac): string {
  if (mac && binding in CONTROL_ONLY) return CONTROL_ONLY[binding]!
  const parts = binding.split(/\+(?=.)/)
  const last = parts.pop()!
  const key = KEY_LABELS[last] ?? last[0]!.toUpperCase() + last.slice(1)
  if (!mac)
    return [
      ...parts.map((part) => part[0]!.toUpperCase() + part.slice(1)),
      key,
    ].join("+")
  return (
    ["alt", "shift", "ctrl"]
      .filter((name) => parts.includes(name))
      .map((name) => MAC_LABELS[name])
      .join("") + key
  )
}
