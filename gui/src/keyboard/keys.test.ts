import { expect, it } from "bun:test"
import { bindingDefaults } from "../../../src/ui/keybind"
import {
  actionNames,
  actionWithKey,
  appKeys,
  FONT_SIZE_KEYS,
  keyLabel,
  pressedKey,
  shiftedDigit,
} from "./keys"

const press = (key: string, code: string, held = "") => ({
  key,
  code,
  ctrlKey: held.includes("c"),
  metaKey: held.includes("m"),
  altKey: held.includes("a"),
  shiftKey: held.includes("s"),
})

it("uses the changed keys of keybinds.yml before its own", () => {
  expect(appKeys({}).command_palette).toEqual(["ctrl+p"])
  const keys = appKeys({
    request_clone: "ctrl+p",
    request_save: "alt+control+D",
    theme_picker: "",
    layout_toggle: "tab",
    env_picker: "ctrl+x ctrl+e",
    pane_expand: "f6",
  })
  expect(keys.request_clone).toEqual(["ctrl+p"])
  expect(keys.command_palette).toEqual([])
  expect(keys.request_save).toEqual(["ctrl+alt+d"])
  expect(keys.theme_picker).toEqual([])
  expect(keys.pane_expand).toEqual(["f6"])
  // Keys that the app cannot use leave its own in place.
  expect(keys.layout_toggle).toEqual(["ctrl+l"])
  expect(keys.env_picker).toEqual(["e"])
  // A key can do one thing for requests and another for environments.
  expect(appKeys({ request_new: "ctrl+k" })).toMatchObject({
    request_clone: [],
    env_clone: ["ctrl+k"],
  })
})

it("shares the filter key between the responses and the jar", () => {
  expect(actionWithKey("/", "cookie_edit", appKeys({}))).toBe("response_query")
  expect(appKeys({ cookie_edit: "/" }).response_query).toEqual([])
  expect(actionWithKey("/", "env_new", appKeys({}))).toBeUndefined()
})

it("has the same default keys as the terminal app", () => {
  const keys = appKeys({})
  const defaults = bindingDefaults()
  for (const name of actionNames)
    expect([name, keys[name].join(" ")]).toEqual([name, defaults[name]])
})

it("reads key presses and leaves typing alone", () => {
  expect(pressedKey(press("˜", "KeyN", "ma"), false, true)).toBe("ctrl+alt+n")
  expect(pressedKey(press("K", "KeyK", "cs"), true, false)).toBe("ctrl+shift+k")
  expect(pressedKey(press("Enter", "Enter", "m"), true, true)).toBe(
    "ctrl+return",
  )
  expect(pressedKey(press("?", "Slash", "s"), false, true)).toBe("?")
  // A Latin American keyboard.
  expect(pressedKey(press("/", "Digit7", "s"), false, true)).toBe("/")
  expect(pressedKey(press("!", "Digit1", "cs"), false, false)).toBe(
    "ctrl+shift+1",
  )
  expect(pressedKey(press("F2", "F2"), true, true)).toBe("f2")
  expect(pressedKey(press("m", "KeyM"), true, true)).toBeNull()
  expect(pressedKey(press("v", "KeyV", "m"), true, true)).toBeNull()
  expect(pressedKey(press("b", "KeyB", "c"), true, true)).toBeNull()
  expect(pressedKey(press("b", "KeyB", "c"), true, false)).toBe("ctrl+b")
  expect(pressedKey(press("l", "KeyL", "m"), false, false)).toBeNull()
  // A Russian keyboard, and one with its letters in other places.
  expect(pressedKey(press("ы", "KeyS", "c"), true, false)).toBe("ctrl+s")
  expect(pressedKey(press("м", "KeyV", "c"), true, false)).toBeNull()
  expect(pressedKey(press("o", "KeyS", "c"), true, false)).toBe("ctrl+o")
  expect(pressedKey(press("Y", "KeyZ", "cs"), true, false)).toBe("ctrl+shift+y")
  // ⌘W stays with the window.
  expect(pressedKey(press("w", "KeyW", "c"), false, true)).toBe("ctrl+w")
  expect(pressedKey(press("w", "KeyW", "c"), true, true)).toBe("ctrl+w")
  expect(pressedKey(press("w", "KeyW", "m"), false, true)).toBeNull()
})

it("changes the font size with the keys of a browser", () => {
  const change = (...args: Parameters<typeof press>) =>
    FONT_SIZE_KEYS[pressedKey(press(...args), false, true)!]
  expect(change("+", "Equal", "ms")).toBe(1)
  expect(change("=", "Equal", "m")).toBe(1)
  // A Spanish keyboard, and the numeric one.
  expect(change("+", "BracketRight", "m")).toBe(1)
  expect(change("+", "NumpadAdd", "m")).toBe(1)
  expect(change("-", "Minus", "m")).toBe(-1)
  expect(change("-", "Minus")).toBeUndefined()
})

it("knows a digit with Shift by its place on the keyboard", () => {
  expect(shiftedDigit(press("!", "Digit1", "s"))).toBe("shift+1")
  expect(shiftedDigit(press("/", "Digit7", "s"))).toBe("shift+7")
  expect(shiftedDigit(press("!", "Digit1", "cs"))).toBeNull()
  expect(shiftedDigit(press("1", "Digit1"))).toBeNull()
  expect(shiftedDigit(press("K", "KeyK", "s"))).toBeNull()
})

it("writes keys like the platform", () => {
  expect(keyLabel("ctrl+alt+n", true)).toBe("⌥⌘N")
  expect(keyLabel("ctrl+alt+n", false)).toBe("Ctrl+Alt+N")
  expect(keyLabel("ctrl+return", true)).toBe("⌘↵")
  expect(keyLabel("f1", false)).toBe("F1")
  expect(keyLabel("ctrl+w", true)).toBe("⌃W")
  expect(keyLabel("ctrl++", true)).toBe("⌘+")
  expect(keyLabel("ctrl+-", false)).toBe("Ctrl+-")
  // ⌥⌘D hides the Dock.
  expect(keyLabel("ctrl+alt+d", true)).toBe("⌃⌥D")
})
