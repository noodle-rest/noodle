import { expect, it } from "bun:test"
import type { SendResult } from "../backend/noodle"
import { bodyView, PREVIEW_LIMIT } from "./bodyView"

const response = (more: object) =>
  ({ size: 10, body: "", ...more }) as unknown as SendResult["response"]
const file = { preview: "pdf" }

it("shows a small file, and a large one only when asked", () => {
  expect(bodyView(response({ file }))).toEqual({
    kind: "pdf",
    shown: true,
    canSwitch: false,
  })
  const large = response({ file, size: PREVIEW_LIMIT + 1 })
  expect(bodyView(large)).toMatchObject({ shown: false, canSwitch: true })
  expect(bodyView(large, true).shown).toBe(true)
  // Hiding a large file does not hide the small one that comes next.
  expect(bodyView(response({ file }), false).shown).toBe(true)
})

it("switches an SVG between its picture and its text", () => {
  const svg = response({ file: { preview: "image" }, body: "<svg/>" })
  expect(bodyView(svg)).toEqual({ kind: "image", shown: true, canSwitch: true })
  expect(bodyView(svg, false).shown).toBe(false)
})

it("has no preview for text, unknown files, and no response", () => {
  for (const other of [
    undefined,
    response({ contentType: "application/json", body: "{}" }),
    // Only a part of an SVG.
    response({ file: {}, body: "<svg>" }),
    response({ file: {} }),
  ])
    expect(bodyView(other)).toEqual({ shown: false, canSwitch: false })
})
