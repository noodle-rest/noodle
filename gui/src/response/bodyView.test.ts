import { expect, it } from "bun:test"
import type { SendResult } from "../backend/noodle"
import { bodyView, PREVIEW_LIMIT } from "./bodyView"

const response = (more: object) =>
  ({
    size: 10,
    body: "",
    headers: {},
    ...more,
  }) as unknown as SendResult["response"]
const file = { preview: "pdf" }

it("shows a small file, and a large one only when asked", () => {
  const small = { kind: "pdf", preview: true, text: "" } as const
  expect(bodyView(response({ file }))).toEqual(small)
  const large = response({ file, size: PREVIEW_LIMIT + 1 })
  expect(bodyView(large)).toMatchObject({ preview: false, other: "preview" })
  expect(bodyView(large, undefined, true)).toMatchObject({
    preview: true,
    other: "hide preview",
  })
  // Hiding a large file does not hide the small one that comes next.
  expect(bodyView(response({ file }), undefined, false)).toEqual(small)
})

it("switches an SVG between its picture and its raw text", () => {
  const svg = response({ file: { preview: "image" }, body: "<svg/>" })
  expect(bodyView(svg)).toMatchObject({ preview: true, other: "raw" })
  expect(bodyView(svg, "formatted", false)).toMatchObject({
    preview: false,
    text: "<svg/>",
    other: "preview",
  })
})

it("switches a text between formatted and raw", () => {
  const json = response({ body: "[1]" })
  const formatted = "[\n  1\n]"
  expect(bodyView(json, formatted)).toEqual({
    preview: false,
    text: formatted,
    other: "raw",
  })
  expect(bodyView(json, formatted, false)).toEqual({
    preview: false,
    text: "[1]",
    other: "formatted",
  })
})

it("switches a stream between its list and its raw text", () => {
  const headers = { "content-type": "text/event-stream" }
  const stream = response({ body: "data: 1\n\n", headers })
  expect(bodyView(stream)).toMatchObject({ list: true, other: "raw" })
  expect(bodyView(stream, undefined, false)).toMatchObject({
    list: false,
    text: "data: 1\n\n",
    other: "list",
  })
})

it("has nothing to switch for other text, unknown files, and no response", () => {
  expect(bodyView(undefined)).toEqual({ preview: false })
  for (const other of [
    { body: "hello" },
    // Only a part of an SVG.
    { file: {}, body: "<svg>" },
    { file: {} },
  ])
    expect(bodyView(response(other))).toEqual({
      preview: false,
      text: response(other)!.body,
    })
})
