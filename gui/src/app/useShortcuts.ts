import { useEffect, useRef } from "react"
import { flushSync } from "react-dom"
import { actionNames, pressedKey, shiftedDigit } from "../keyboard/keys"
import { isTyping, jumpTo, navigate, TYPE } from "../keyboard/navigation"
import { isMac } from "../platform"
import type { AppActions } from "./actions"
import type { AppState } from "./useAppState"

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
    inSettings,
    closeSettings,
    current,
    full,
    openRequestTab,
  } = app
  const keyDown = (event: KeyboardEvent) => {
    // AltGr types letters, such as the Polish ń, and also reports Ctrl and Alt.
    if (!isMac && event.getModifierState("AltGraph")) return
    const target = event.target as Element
    // The settings ask for a new key.
    if (target.closest("[data-captures]")) return
    const typing = isTyping(target)
    // A letter does nothing in a field that is only for reading.
    let pressed = pressedKey(
      event,
      typing && !target.matches("input:read-only"),
    )
    const digit = pressed && shiftedDigit(event)
    if (digit && actionNames.some((name) => keys[name].includes(digit)))
      pressed = digit
    if (jumping && !event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      const letter = event.key.toLowerCase()
      if (letter === "s") flushSync(() => setSidebarHidden(false))
      // These two also open while they are not in view, like in the terminal app.
      const hidden = ({ v: "Assert", c: "Capture" } as const)[letter]
      if (hidden && current && full !== "response")
        flushSync(() => openRequestTab(hidden))
      if (
        letter === "escape" ||
        keys.jump_mode.includes(pressed!) ||
        jumpTo(letter)
      )
        setJumping(false)
      return
    }
    // A dialog can have the button of an action, such as an entry of the timeline.
    const open = document.querySelector("dialog[open]")
    const control = actionNames
      .filter((name) => open && keys[name].includes(pressed!))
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
    if (!name) {
      if (open) return
      if (event.key === "Escape" && !typing && notice?.error)
        setNotice(undefined)
      else if (
        event.key === "Escape" &&
        !typing &&
        !target.matches(TYPE) &&
        (inEditor || inSettings)
      )
        (inEditor ? closeEditor : closeSettings)()
      else if (!navigate(event, activePane)) return
      // Editors must not handle the key too.
      event.preventDefault()
      event.stopPropagation()
      return
    }
    // Any dialog, palette, or menu, also the list of a Select.
    if (open) {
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
