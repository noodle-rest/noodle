import { useEffect, useRef } from "react"
import { flushSync } from "react-dom"
import {
  actionNames,
  FONT_SIZE_KEYS,
  FORMAT_KEYS,
  pressedKey,
  shiftedDigit,
  type ActionName,
} from "../keyboard/keys"
import { isTyping, jumpTo, navigate, TYPE } from "../keyboard/navigation"
import { isMac } from "../platform"
import { arrowTarget } from "../requests/tree"
import type { AppActions } from "./actions"
import type { AppState } from "./useAppState"

/** What else works while the settings are open: closing them, Save, and removing. */
const IN_WINDOW = new Set<ActionName>([
  "settings_open",
  "request_save",
  "env_save",
  "browse_delete",
])
const UNDO_KEYS: Record<string, string> = {
  "ctrl+z": "undo",
  "ctrl+shift+z": "redo",
}
const windowPane = (target: Element) =>
  target.closest('[data-pane="request"]') ? "request" : "sidebar"

/** Handles every key of the window. */
export function useShortcuts(app: AppState, { works, run }: AppActions) {
  const {
    inEditor,
    notice,
    setNotice,
    dialog,
    setDialog,
    setSidebarHidden,
    activePane,
    jumping,
    setJumping,
    keys,
    closeEditor,
    preferences,
    current,
    folder,
    full,
    openRequestTab,
    yaml,
    docs,
    inRunner,
    inResult,
    closeResult,
    goBack,
    inCollection,
    runner,
    collection,
    moveItem,
  } = app
  const keyDown = (event: KeyboardEvent) => {
    // An update is about to end the app, and would lose what this opens.
    if (document.body.inert) return
    // AltGr types letters, such as the Polish ń, and also reports Ctrl and Alt.
    if (!isMac && event.getModifierState("AltGraph")) return
    const target = event.target as Element
    // The settings ask for a new key.
    if (target.closest("[data-captures]")) return
    // Escape ends the drag; its own listener gets the key.
    if (document.querySelector("nav.dragging")) return
    const typing = isTyping(target)
    // A letter does nothing in a field that is only for reading.
    let pressed = pressedKey(
      event,
      typing && !target.matches("input:read-only"),
    )
    if (
      target.closest(".markdown") &&
      Object.values(FORMAT_KEYS).includes(pressed!)
    )
      return
    const larger = FONT_SIZE_KEYS[pressed!]
    if (larger) {
      event.preventDefault()
      return app.setFontSize(app.settings.gui_font_size + larger)
    }
    // On a Mac, the menu has this key. It asks only when something is unsaved.
    if (!isMac && pressed === "ctrl+q") {
      event.preventDefault()
      return setDialog("quit")
    }
    // The engine of the window on Linux does not undo in a field by itself.
    const undo = UNDO_KEYS[pressedKey(event, false)!]
    if (!isMac && undo && typing && target.matches("input, textarea")) {
      event.preventDefault()
      document.execCommand(undo)
      return
    }
    const digit = pressed && shiftedDigit(event)
    if (digit && actionNames.some((name) => keys[name].includes(digit)))
      pressed = digit
    if (jumping && !event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      const letter = event.key.toLowerCase()
      if (letter === "s") flushSync(() => setSidebarHidden(false))
      // These two also open while they are not in view, like in the terminal app.
      const hidden = ({ v: "Assert", c: "Capture" } as const)[letter]
      if (hidden && current && !yaml.isOpen && full !== "response")
        flushSync(() => openRequestTab(hidden))
      // It has no tab to jump to.
      const toDocs = letter === "w" && !!(current || folder) && !yaml.isOpen
      if (toDocs) docs.toggle()
      if (
        letter === "escape" ||
        toDocs ||
        keys.jump_mode.includes(pressed!) ||
        jumpTo(letter)
      )
        setJumping(false)
      return
    }
    // A dialog can have the button of an action, such as an entry of the timeline.
    const dialogs = document.querySelectorAll("dialog[open]")
    const open = dialogs[0]
    /** It moves like the page does, unless something is open over it. */
    const inWindow = !!dialogs[dialogs.length - 1]?.matches(".settings-window")
    const control = actionNames
      .filter((name) => open && !inWindow && keys[name].includes(pressed!))
      .map((name) =>
        open!.querySelector<HTMLElement>(`[data-action="${name}"]`),
      )
      .find((it) => it)
    if (control) {
      event.preventDefault()
      // Its text must not get the key too.
      event.stopPropagation()
      control.click()
      if (control.matches("input")) control.focus()
      return
    }
    const matches = actionNames.filter(
      (name) =>
        keys[name].includes(pressed!) && (works[name]?.(typing) ?? true),
    )
    // A key of the selected row goes first: Ctrl+T also opens the themes.
    const name = matches.find((name) => works[name]) ?? matches[0]
    const arrow = /^alt\+(up|down|left|right)$/.exec(pressed ?? "")?.[1]
    const row = target.closest<HTMLElement>("[data-place]")
    /** The button of the active pane whose key is always this letter. */
    const letter =
      !typing && !open && /^[a-z]$/.test(pressed ?? "")
        ? document.querySelector<HTMLElement>(
            `[data-pane="${activePane}"]:not([inert]) [data-letter="${pressed}"]`,
          )
        : null
    if (!name) {
      if (open && !inWindow) return
      if (event.key === "Escape" && !typing && (notice?.error || notice?.stays))
        setNotice(undefined)
      else if (
        event.key === "Escape" &&
        !typing &&
        !target.matches(TYPE) &&
        (inEditor || inWindow)
      )
        (inWindow ? preferences.close : closeEditor)()
      else if (
        event.key === "Escape" &&
        (inRunner || inCollection) &&
        // The filter of the runner first loses its text.
        (target.closest(".find") ? !runner.options.filter : !typing) &&
        !target.matches(TYPE) &&
        // The search of a body closes first.
        !target.closest(".cm-editor")?.querySelector(".cm-panel")
      )
        (inResult ? closeResult : goBack)()
      else if (inRunner && !typing && !open && pressed === "ctrl+a")
        // It would select the text of the page.
        document.querySelector<HTMLElement>(".choose .all .check")?.click()
      else if (
        inResult &&
        app.failures.length &&
        activePane !== "sidebar" &&
        !typing &&
        !open &&
        pressed === "o"
      )
        app.openFailure()
      else if (letter) letter.click()
      else if (arrow && !open && !inEditor && row) {
        const target = arrowTarget(collection!.tree, row.dataset.place!, arrow)
        if (target) void moveItem(row.dataset.place!, target)
      } else if (!navigate(event, inWindow ? windowPane(target) : activePane))
        return
      // Editors must not handle the key too.
      event.preventDefault()
      event.stopPropagation()
      return
    }
    // Any dialog, palette, or menu, also the list of a Select.
    if (open && !(inWindow && IN_WINDOW.has(name))) {
      if (dialog !== "shortcuts" || name !== "help_toggle") return
      event.preventDefault()
      return setDialog(null)
    }
    event.preventDefault()
    // Holding the key would send and cancel in turns.
    if (event.repeat && name === "request_send") return
    void run[name](target)
  }
  const keyDownRef = useRef(keyDown)
  keyDownRef.current = keyDown
  useEffect(() => {
    // Capture, so that editors do not handle Send first.
    const onKey = (event: KeyboardEvent) => keyDownRef.current(event)
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [])
}
