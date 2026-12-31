import { EditorView } from "codemirror"
import { flushSync } from "react-dom"
import type { FocusKind } from "./footer"
import { menuTarget } from "./menuKeys"

/**
 * Keyboard navigation like the terminal app. The focused element is the whole
 * state: a focused row is selected, and a focused text inside it is being edited.
 */
export type Pane = "sidebar" | "url" | "request" | "response"

const TEXT =
  'textarea, .cm-content, input:not([type="checkbox"], [type="radio"])'
/** A text of many lines, where Enter adds a line. */
const LINES = ".lines .cm-content"
/** Not the button over YAML, whose text is all of the pane, or that of Activity, which has a key. */
const ROW =
  ".toolbar:not(.over-yaml, .activity + .toolbar), .kv, .setting, .cookie[tabindex], .activity button, .inherited button, .pickrow, .run-line, .ran button:enabled, .about .update, .links button"
/** In one line, where the arrows go from one to the next. */
const LINE = ".links button, .script-order button, .stepper button"
/** The text of the bar at the top: an address, or the name of an environment. */
const BAR_TEXT = ".cm-content, input"
const ITEMS: Record<Pane, string> = {
  sidebar: ".row",
  url: ".none",
  request: ROW,
  response: ".timeline > li > button, .cookies li > button, .stream-list",
}

const all = (root: ParentNode, selector: string) => [
  ...root.querySelectorAll<HTMLElement>(selector),
]
/** A hidden pane is inert at once, also while it still moves out of view. */
const isShown = (element: HTMLElement) =>
  !!element.offsetParent && !element.closest("[inert]")
/**
 * Moves the focus to the next control in a dialog, and around at its ends.
 * Safari's engine itself only stops at texts.
 */
export function tabThrough(dialog: HTMLElement, back: boolean) {
  const stops = all(
    dialog,
    'button, input, select, textarea, iframe, .cm-content, [tabindex="0"]',
  ).filter(
    (stop) =>
      isShown(stop) &&
      stop.checkVisibility({ visibilityProperty: true }) &&
      // The arrows move between the choices of a group.
      !stop.matches(
        ':disabled, [tabindex="-1"]:not(.browse), [type="radio"]:not(:checked)',
      ),
  )
  const at = stops.indexOf(document.activeElement as HTMLElement)
  const next = stops.at(
    back ? Math.max(at, 0) - 1 : (at + 1) % (stops.length || 1),
  )
  next?.focus()
  if (next instanceof HTMLInputElement) next.select()
}
/** The window of the settings while it is open, which has panes of its own, or the page. */
const scope = () => document.querySelector(".settings-window[open]") ?? document
/** The panes in view, in the order of Tab. */
const panes = () =>
  all(scope(), "[data-pane]:not([data-locked])").filter(isShown)
const paneElement = (name: Pane) =>
  panes().find(({ dataset }) => dataset.pane === name)

/** Whether keys go into this text; a text to read leaves them to the app. */
export const isTyping = (target: Element) =>
  !!target.closest(".cm-panel") ||
  (target.matches(TEXT) && target.getAttribute("aria-readonly") !== "true")

export function focusKind(target: Element): FocusKind {
  if (target.closest(".cm-panel") || target.matches(".filter input"))
    return "search"
  if (target.matches(LINES)) return "description"
  if (isTyping(target)) {
    if (target.closest(".markdown")) return "markdown"
    return target.closest(".editor") ? "code" : "text"
  }
  if (target.closest(".certificates .kv")) return "certificate"
  if (target.closest(".cookie[tabindex]")) return "cookie"
  return target.closest(`${ROW}, ${ITEMS.response}`) ? "row" : "none"
}

const editor = (field: HTMLElement) =>
  field.matches(".cm-content")
    ? EditorView.findFromDOM(field.closest<HTMLElement>(".cm-editor")!)
    : null

const textOf = (field: HTMLElement) =>
  editor(field)?.state.doc.toString() ?? (field as HTMLInputElement).value

function setText(field: HTMLElement, text: string) {
  const view = editor(field)
  if (view)
    return view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: text },
    })
  // Past React, which would not see the change of a value that it set itself.
  Object.getOwnPropertyDescriptor(
    Object.getPrototypeOf(field),
    "value",
  )!.set!.call(field, text)
  field.dispatchEvent(new Event("input", { bubbles: true }))
}

/** The type of a variable, the list of a check, or the button of a file or a passphrase: also a stop of Tab in its row. */
export const TYPE =
  ".secrets .flip:enabled, .choices .pick:enabled, .browse:enabled, .forget"

const FILTER_KEYS = /^(Enter|ArrowDown|Escape)$/
const isEditable = (field: Element) => !field.matches(":disabled, :read-only")
const fieldsOf = (row: Element) => all(row, TEXT).filter(isEditable)

function editText(field: HTMLElement) {
  field.focus()
  const view = editor(field)
  const end = textOf(field).length
  if (view) view.dispatch({ selection: { anchor: end } })
  else if ((field as HTMLInputElement).type === "number")
    (field as HTMLInputElement).select()
  else (field as HTMLInputElement).setSelectionRange(end, end)
}

/** The text whose cursor was taken away. */
let left: Element | null = null

/**
 * Safari's engine types where the last cursor was, also when that text lost the
 * focus. Without the cursor it does not, and the text gets it back with the focus.
 */
function moveCursor(target: Element) {
  if (isTyping(target)) {
    if (target === left) editor(target as HTMLElement)?.focus()
    left = null
    return
  }
  const selection = getSelection()
  const node = selection?.anchorNode
  const element = node instanceof Element ? node : node?.parentElement
  const text = element?.closest(".cm-content")
  if (!text || !isTyping(text)) return
  selection!.removeAllRanges()
  left = text
}

/** The last row outside a dialog, which a palette over it can still change. */
let behind: HTMLElement | null = null
export const rowBehind = () => (behind?.isConnected ? behind : null)

/** The row that is being edited, with its texts from before. */
let editing: { row: Element; texts: string[] } | null = null
/** The last row in the sidebar, with the open request or folder at that time. */
let visited: { row: HTMLElement; open: Element | null } | null = null

const openRow = () => scope().querySelector('.row[aria-current="true"]')

export function noteFocus(target: Element) {
  moveCursor(target)
  if (!target.closest("dialog")) behind = target.closest<HTMLElement>(ROW)
  const link = target.closest<HTMLElement>(".row")
  if (link) visited = { row: link, open: openRow() }
  const row = target.closest(ROW)
  const edits =
    isTyping(target) || (row === editing?.row && target.matches(TYPE))
  const edited = edits ? row : null
  if (edited !== (editing?.row ?? null))
    editing = edited && { row: edited, texts: fieldsOf(edited).map(textOf) }
}

/**
 * Before a save. What it returns shows what was saved, to which Escape then goes
 * back in the same row, and not to the texts from before or typed since.
 */
export function noteSaving() {
  const edit = editing
  const texts = () => (edit ? fieldsOf(edit.row).map(textOf) : [])
  const sent = texts()
  return (show: () => void) => {
    const typed = texts()
    flushSync(show)
    if (edit)
      edit.texts = texts().map((text, at) =>
        typed[at] === sent[at] ? text : sent[at]!,
      )
  }
}

function sidebarRow(root: Element) {
  const open = openRow()
  const row = visited?.row
  // Another request may have opened since, from the palette for example.
  if (row && root.contains(row) && visited!.open === open) return row
  return (open ?? root.querySelector(".row")) as HTMLElement | null
}

/** Focuses the first thing of a pane; backward, the text of the bar at the top. */
export function enterPane(name: Pane, backward = false): boolean {
  const root = paneElement(name)
  if (!root) return false
  const find = (selector: string) => root.querySelector<HTMLElement>(selector)
  const target =
    name === "sidebar"
      ? sidebarRow(root)
      : name === "url"
        ? find(
            backward
              ? BAR_TEXT
              : ".find .cm-content, .pick:enabled, .title input",
          )
        : (find(ITEMS[name]) ?? find(".cm-content") ?? find(".scroll, iframe"))
  ;(target ?? root).focus()
  return true
}

/** Ends editing a row: its changes stay, or its texts from before return. */
function finish(row: HTMLElement, undo: boolean) {
  const before = editing?.row === row ? editing.texts : []
  if (undo)
    fieldsOf(row).forEach((field, index) => {
      const text = before[index]
      // Each one before the next, which starts from the result.
      if (text !== undefined && text !== textOf(field))
        flushSync(() => setText(field, text))
    })
  const remove = row.querySelector<HTMLElement>(".remove:enabled")
  if (row.matches(".kv") && remove && all(row, TEXT).every((f) => !textOf(f)))
    flushSync(() => remove.click())
  row.focus()
}

function editRow(row: HTMLElement, key: string) {
  if (row.matches(".pickrow") || (key === " " && row.matches(".kv")))
    return row.querySelector<HTMLElement>(".check:enabled")?.click()
  const [field] = fieldsOf(row)
  if (field) return key === "Enter" ? editText(field) : undefined
  // A secret of the process environment has nothing to edit.
  if (row.matches(".kv")) return
  const choices = all(row, 'input[type="radio"]')
  const chosen = choices.findIndex((choice) => choice.matches(":checked"))
  if (choices.length) choices[(chosen + 1) % choices.length]!.click()
  // Its buttons format what is selected in the text.
  else if (row.querySelector(".stepper"))
    row.querySelector<HTMLElement>(".stepper button")!.focus()
  else if (row.matches(".formats"))
    row.parentElement!.querySelector<HTMLElement>(".cm-content")!.focus()
  else
    row
      .querySelector<HTMLElement>('button:not([tabindex="-1"]), .switch')
      ?.click()
}

/** The selected row of the request, while none of its texts is being edited. */
export const selectedRow = () => {
  const target = document.activeElement
  if (!target || isTyping(target)) return null
  return target.closest<HTMLElement>(ROW)
}

/** Handles the keys that move between and inside the panes; false for others. */
export function navigate(event: KeyboardEvent, active: Pane): boolean {
  const { key, shiftKey } = event
  if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing)
    return false
  const target = event.target as HTMLElement
  // The start page has no panes. From anywhere, because a click beside its rows takes
  // the focus away.
  const start = scope() === document && document.querySelector(".welcome")
  if (start && /^(Arrow(Up|Down)|Home|End)$/.test(key)) {
    const rows = all(start, "button")
    const labels = rows.map(() => "")
    rows[menuTarget(labels, rows.indexOf(target), key)]?.focus()
    return true
  }
  // These have their own keys: a text search, the messages of a stream, a divider, a list of completions,
  // and the help for a call, which Escape closes.
  if (
    target.closest(".cm-panel") ||
    target.matches(".filter input") ||
    (target.matches(".stream-list") &&
      !/^(Tab|Escape|ArrowLeft|ArrowRight)$/.test(key)) ||
    (key.startsWith("Arrow") && target.closest('[role="separator"]')) ||
    document.querySelector(".cm-tooltip-autocomplete") ||
    (key === "Escape" && document.querySelector(".cm-tooltip.call"))
  )
    return false
  const root = paneElement(active)
  const typing = isTyping(target)
  const row = target.closest<HTMLElement>(ROW)

  // The filter of the runner is over its list.
  if (target.matches(".find .cm-content") && FILTER_KEYS.test(key)) {
    if (key !== "Escape") return enterPane("request")
    if (textOf(target)) {
      setText(target, "")
      return true
    }
  }

  const onType = target.matches(TYPE) && /^(Tab|Escape)$/.test(key)
  if (row && (typing || onType)) {
    if (key === "Escape") finish(row, true)
    else if (key === "Enter") {
      // A line of a description, or one more tag.
      if (target.matches(LINES)) return false
      if (target.closest(".tags") && textOf(target)) return false
      finish(row, false)
    } else if (key !== "Tab") return false
    else if (target.matches(LINES)) finish(row, false)
    else if (!shiftKey || !typing) {
      const fields = all(row, `${TEXT}, ${TYPE}`).filter(
        (field) => field.matches(TYPE) || isEditable(field),
      )
      const at = fields.indexOf(target) + (shiftKey ? -1 : 1)
      const next = fields.at(at % fields.length)!
      if (next.matches(TYPE)) next.focus()
      else editText(next)
    } else {
      const tab = root?.querySelector<HTMLElement>(
        '.tabs [aria-pressed="true"]',
      )
      // In the terminal app it does nothing in a header or a param.
      if (!["h", "p"].includes(tab?.dataset.jump ?? "")) enterPane("url", true)
    }
    return true
  }

  const body = root?.querySelector<HTMLElement>(".editor .cm-content")
  const inBody = typing && active === "request" && !!root?.querySelector(ROW)
  /** Of the YAML or the documentation, which have the place of the tabs. */
  const close =
    active === "request"
      ? root?.querySelector<HTMLElement>(".tabs .close")
      : null
  if (key === "Tab") {
    if (inBody && shiftKey) return enterPane("request")
    if (close && typing && shiftKey) {
      close.focus()
      return true
    }
    if (close && target === close && !shiftKey) return enterPane("request")
    if (active === "request" && row?.matches(".toolbar") && body && !shiftKey) {
      body.focus()
      return true
    }
    if (active === "url" && root?.contains(target)) {
      const bar = all(
        root,
        `.pick:enabled, :is(${BAR_TEXT}):enabled, .cm-content`,
      )
      const at = bar.indexOf(target)
      // From a button at the end, or the bar itself, the text is next.
      const next =
        at < 0 ? (shiftKey ? null : bar.at(-1)) : bar[at + (shiftKey ? -1 : 1)]
      if (next) {
        next.focus()
        return true
      }
    }
    const order = panes()
    const at = order.indexOf(root!) + (shiftKey ? -1 : 1)
    const next = order[(at + order.length) % order.length]
    return !!next && enterPane(next.dataset.pane as Pane, shiftKey)
  }
  if (key === "Escape") {
    // The search of a response closes first.
    if (target.closest(".cm-editor")?.querySelector(".cm-panel")) return false
    if (close) {
      close.click()
      return true
    }
    if (inBody) return enterPane("request")
    if (active === "request" && target !== root && root?.contains(target))
      root.focus()
    else if (!enterPane("sidebar")) root?.focus()
    return true
  }
  if (typing || shiftKey || !root) return false

  // The request of the open result, as in the terminal app.
  const toRequest =
    key.toLowerCase() === "o" &&
    active !== "sidebar" &&
    document.querySelector<HTMLElement>(".run-details .to-request")
  if (toRequest) {
    toRequest.click()
    return true
  }

  if (key === "Enter" || key === " ") {
    if (active !== "request" || target.closest("button")) return false
    if (row) editRow(row, key)
    else if (key === "Enter") enterPane("request")
    return true
  }

  const step = { ArrowLeft: -1, ArrowRight: 1 }[key]
  if (step && active === "sidebar") {
    const folder = sidebarRow(root)
    if (folder?.ariaExpanded === String(step < 0))
      folder.querySelector<HTMLElement>(".arrow")!.click()
    folder?.focus()
    return true
  }
  if (step && target.matches(LINE)) {
    const line = all(root, LINE)
    line[line.indexOf(target) + step]?.focus()
    return true
  }
  if (step) {
    const tabs = all(root, ".tabs button")
    if (!tabs.length) return false
    const from = target.matches(".tabs .add")
      ? target
      : tabs.find((tab) => tab.ariaPressed === "true")!
    const at = tabs.indexOf(from) + step
    const next = tabs[(at + tabs.length) % tabs.length]!
    if (next.matches(".add")) next.focus()
    else next.click()
    // Without a selected row, the request stays without one.
    if (active === "request" && target === root && !next.matches(".add"))
      root.focus()
    return true
  }

  if (key === "ArrowDown" && target.matches(".script-order button"))
    return body ? (body.focus(), true) : enterPane("request")
  // In a text, the arrows move its own cursor.
  if (target.closest(".editor")) return false
  // Nothing to move to: only Enter opens the methods, or selects a row again.
  // The list of a run gets the focus before its rows are there.
  const inRequest = active === "request" && !target.matches(".scroll.runs")
  if (active === "url" || (inRequest && !row)) return key.startsWith("Arrow")
  if (active === "request" && row?.matches(".toolbar") && body) {
    if (key !== "ArrowDown" && key !== "ArrowUp") return false
    body.focus()
    return true
  }
  const items = all(root, ITEMS[active])
  const at = items.indexOf(
    (active === "sidebar"
      ? sidebarRow(root)
      : target.closest<HTMLElement>(ITEMS[active]))!,
  )
  let next = menuTarget(
    items.map(() => ""),
    at,
    key,
  )
  if (!items[next]) return false
  // Only lists that can grow, and the history, go around.
  const around = at >= 0 && (key === "ArrowDown") !== next > at
  const wraps =
    active === "response" || items[at]?.matches(".kv, .toolbar, [data-wraps] *")
  if (around && key.startsWith("Arrow") && !wraps) next = at
  const item = items[next]!
  item.focus()
  // Not the row that creates an environment.
  if (item.matches("[aria-current]") && item !== openRow()) item.click()
  return true
}

/** The targets of the jump mode, by the letters of the terminal app. */
export function jumpTo(letter: string): boolean {
  const target = all(document, `[data-jump="${CSS.escape(letter)}"]`)[0]
  const pane = target?.closest<HTMLElement>("[data-pane]")
  if (!target || !isShown(target) || !pane) return false
  const name = pane.dataset.pane as Pane
  if (target.matches(".tabs button:not(.add)")) target.click()
  if (target.matches(".pick, .add")) {
    target.focus()
    return true
  }
  return enterPane(name, target.matches(".var-input, .title"))
}
