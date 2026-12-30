import { expect, it } from "bun:test"
import {
  DEFINE_KEY,
  FOLD_KEY,
  footerHints,
  keyPress,
  SELECT_ALL_KEY,
} from "./footer"

/** The words on both sides, for a clean request with no response. */
const words = (state: Partial<Parameters<typeof footerHints>[0]>) => {
  const { left, right } = footerHints({
    pane: "request",
    focus: "none",
    request: true,
    collection: true,
    requestTab: "Headers",
    responseText: false,
    overlay: false,
    jumping: false,
    ...state,
  })
  return [left, right].map((side) => side.map(({ word }) => word).join(", "))
}

it("keeps what works everywhere, and saving, in one place", () => {
  const general = "shortcuts, commands"
  for (const pane of ["sidebar", "url", "request", "response"] as const)
    for (const dirty of [false, true])
      for (const environments of [false, true]) {
        const [left, right] = words({ pane, dirty, environments })
        expect(right).toEndWith(general)
        expect(left!.startsWith("save")).toBe(dirty || environments)
      }
  expect(words({ collection: false })).toEqual(["", general])
})

it("offers to save and to revert only what changed", () => {
  const right = "expand, shortcuts, commands"
  expect(words({})).toEqual(["", right])
  expect(words({ dirty: true })).toEqual(["save, revert all", right])
  // The key to revert does not work while typing.
  expect(words({ dirty: true, focus: "text" })).toEqual(["save", right])
  const environments = true
  expect(words({ environments })[0]).toBe("save")
  expect(words({ environments, dirty: true })[0]).toBe("save, discard")
})

it("shows what the focused place can do", () => {
  const left = (state: Parameters<typeof words>[0]) => words(state)[0]
  expect(left({ pane: "sidebar" })).toBe("new, new folder, clone, delete")
  expect(left({ pane: "sidebar", request: false })).toBe("new, new folder")
  const folder = { request: false, folder: true }
  expect(left({ ...folder, pane: "sidebar" })).toBe("new, new folder, delete")
  expect(left({ ...folder, dirty: true })).toBe("save, revert all")
  expect(left({ ...folder, requestTab: "Activity", focus: "row" })).toBe("open")
  expect(left({ focus: "row" })).toBe("toggle, revert")
  expect(left({ focus: "row", requestTab: "Auth" })).toBe("revert")
  const body = { requestTab: "Body" }
  expect(left({ ...body, focus: "row" })).toBe("revert")
  expect(left({ ...body, focus: "row", bodyType: "multipart" })).toBe(
    "toggle, revert",
  )
  expect(left({ ...body, focus: "code" })).toBe("fold")
  expect(left({ ...body, focus: "text", bodyType: "multipart" })).toBe("")
  expect(left({ focus: "row", requestTab: "Assert" })).toBe("toggle, revert")
  expect(left({ focus: "row", requestTab: "Tests" })).toBe("revert")
  expect(left({ requestTab: "Settings", focus: "description" })).toBe(
    "new line, done, cancel",
  )
  expect(left({ requestTab: "Documentation", focus: "markdown" })).toBe(
    "bold, italic",
  )
  expect(left({ view: true, focus: "code" })).toBe("fold, close")
  const response = { pane: "response", responseText: true } as const
  expect(left({ ...response, view: true })).toBe("fold, filter, copy")
  expect(left(response)).toBe("fold, filter, copy")
  expect(left({ ...response, focus: "search" })).toBe("close filter, copy")
  expect(left({ pane: "response", focus: "row" })).toBe("open")
  expect(left({ ...response, otherView: "raw", list: true })).toBe(
    "raw, filter, copy",
  )
  expect(left({ ...response, list: true, focus: "row" })).toBe(
    "open, filter, copy",
  )
  expect(left({ ...response, otherView: "visual", otherFormat: "raw" })).toBe(
    "visual, raw, fold, filter, copy",
  )
  expect(left({ ...response, otherView: "preview" })).toBe(
    "preview, fold, filter, copy",
  )
  const file = { complete: true, saved: false }
  expect(left({ ...response, file })).toBe("fold, filter, copy, save file")
  const drawing = { ...file, isText: true }
  expect(left({ pane: "response", otherView: "raw", file: drawing })).toBe(
    "raw, save file, copy, copy details",
  )
  expect(left({ pane: "response", file })).toBe(
    "save file, copy base64, copy details",
  )
  expect(left({ pane: "response", file: { ...file, saved: true } })).toBe(
    "save file, open file, copy base64, copy details",
  )
  expect(
    left({
      pane: "response",
      file: { complete: false, saved: false, copyError: "Only a part" },
    }),
  ).toBe("copy details")
  expect(left({ pane: "response", otherTab: true })).toBe("copy")
  expect(left({ pane: "response", otherTab: true, focus: "row" })).toBe(
    "open, copy",
  )
  const environments = true
  expect(left({ environments, pane: "sidebar" })).toBe(
    "save, new, clone, delete",
  )
  expect(left({ environments, focus: "row" })).toBe(
    "save, toggle, secret, reveal, revert",
  )
})

it("shows what a long value and a script can do", () => {
  const left = (state: Parameters<typeof words>[0]) => words(state)[0]
  const response = { pane: "response", responseText: true } as const
  expect(left({ ...response, atValue: "hide" })).toStartWith(
    "hide, copy value, save value",
  )
  // Enter opens the row of a value, like every other row.
  expect(left({ ...response, atValue: "row" })).toStartWith("copy value")
  const script = { file: true, order: true }
  for (const focus of ["none", "text"] as const)
    expect(left({ requestTab: "Pre Script", focus, script })).toBe(
      "open in editor, order",
    )
})

it("shows what the value, the entry, or the variable at the cursor can do", () => {
  const left = (state: Parameters<typeof words>[0]) => words(state)[0]
  const response = { pane: "response", responseText: true } as const
  expect(left({ ...response, canCheck: true })).toStartWith("check value")
  const entry = { pane: "response", focus: "row" } as const
  expect(left({ ...entry, picked: 1 })).toBe("select, open")
  expect(left({ ...entry, picked: 2 })).toBe("select, compare, open")
  expect(left({ pane: "url", missing: "team" })).toBe("set team")
  expect(left({ view: true, changes: true })).toBe("close")
})

it("shows what the settings of the collection can do", () => {
  const settings = "Certificates"
  const left = (state: Parameters<typeof words>[0]) => words(state)[0]
  expect(left({ settings, pane: "sidebar", request: false })).toBe(
    "new, new folder",
  )
  expect(left({ settings, focus: "certificate" })).toBe(
    "edit, on or off, remove, close",
  )
  expect(left({ settings, focus: "row" })).toBe("change, close")
  expect(left({ settings })).toBe("close")
  expect(left({ settings: "Proxy", focus: "row" })).toBe("change, close")
  const cookies = { settings: "Cookies" } as const
  expect(left({ ...cookies, focus: "cookie" })).toBe(
    "new, filter, edit, delete, close",
  )
  expect(left({ ...cookies, focus: "search" })).toBe("close filter")
  expect(left({ settings, focus: "text" })).toBe("save, cancel")
})

it("shows what the runner can do", () => {
  const left = (state: object, change: object = {}) =>
    words({
      ...{ pane: "request" as const, request: false },
      runner: { tab: "Results", hasRun: true, open: false, ...state },
      ...change,
    })[0]
  expect(left({ tab: "Requests" })).toBe("select, select all, filter, close")
  expect(left({})).toBe("open, filter, close")
  expect(left({ hasRun: false })).toBe("close")
  expect(left({ open: true })).toBe("close, open request, filter")
  expect(left({ open: true, failed: true })).toBe("close, open failure, filter")
  expect(left({ tab: "Options" })).toBe("close")
  expect(left({ tab: "Options" }, { focus: "row" })).toBe("change, close")
  expect(left({}, { pane: "url" })).toBe("")
})

it("presses the key of its label", () => {
  expect(keyPress("Space").key).toBe(" ")
  expect(keyPress("Esc").key).toBe("Escape")
  expect(keyPress("↵").key).toBe("Enter")
  expect(keyPress("O")).toEqual({
    key: "o",
    altKey: false,
    ctrlKey: false,
    metaKey: false,
  })
  expect(keyPress(FOLD_KEY)).toEqual({
    key: "g",
    altKey: false,
    ctrlKey: true,
    metaKey: false,
  })
  expect(keyPress(DEFINE_KEY)).toMatchObject({ key: "Enter", altKey: true })
  const { ctrlKey, metaKey } = keyPress(SELECT_ALL_KEY)
  expect(ctrlKey || metaKey).toBe(true)
})
