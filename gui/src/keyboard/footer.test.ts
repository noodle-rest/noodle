import { expect, it } from "bun:test"
import { footerHints } from "./footer"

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

it("shows what the settings of the collection can do", () => {
  const settings = "Certificates"
  const left = (state: Parameters<typeof words>[0]) => words(state)[0]
  expect(left({ settings, pane: "sidebar", request: false })).toBe(
    "new, new folder",
  )
  expect(left({ settings, focus: "certificate" })).toBe(
    "edit, on or off, remove",
  )
  expect(left({ settings, focus: "row" })).toBe("change")
  expect(left({ settings: "Proxy", focus: "row" })).toBe("change")
  const cookies = { settings: "Cookies" } as const
  expect(left({ ...cookies, focus: "cookie" })).toBe(
    "new, filter, edit, delete",
  )
  expect(left({ ...cookies, focus: "search" })).toBe("close filter")
  expect(left({ settings, focus: "text" })).toBe("save, cancel")
})

it("shows what the runner can do", () => {
  const left = (state: object, pane: "request" | "url" = "request") =>
    words({
      pane,
      request: false,
      runner: { showsRun: true, running: false, open: false, ...state },
    })[0]
  expect(left({ showsRun: false })).toBe("select")
  expect(left({})).toBe("open, back to the selection")
  expect(left({ running: true })).toBe("open")
  expect(left({ open: true })).toBe("back to the selection, open request")
  expect(left({}, "url")).toBe("")
})
