import { expect, it } from "bun:test"
import { EditorState } from "@codemirror/state"
import { LARGE_VALUE_LIMIT } from "../../../src/ui/largeValue"
import { atCursor, findLarge } from "./largeValues"
import { valueFile } from "./valueActions"

const long = "ab ".repeat(LARGE_VALUE_LIMIT / 2)
const picture = `data:image/png;base64,${"A".repeat(LARGE_VALUE_LIMIT)}`

it("finds the long strings of JSON at their places in the text", () => {
  const text = `{\n  "a": 1,\n  "b": ${JSON.stringify(long)}, "c": ${JSON.stringify(picture)}\n}`
  const found = findLarge(text)
  expect(found.map(({ from, to }) => JSON.parse(text.slice(from, to)))).toEqual(
    [long, picture],
  )

  const { doc } = EditorState.create({ doc: text })
  const [first, second] = found
  expect(atCursor(found, doc, 0)).toBeUndefined()
  // Beside them, the first one of the line.
  expect(atCursor(found, doc, doc.line(3).from)).toBe(first)
  expect(atCursor(found, doc, second!.from)).toBe(second)
  expect(atCursor(found, doc, doc.length)).toBeUndefined()

  expect(valueFile(first!.large, "Get a/b")).toBe("b-value.txt")
  expect(valueFile(second!.large, "Get")).toBe("Get-value.png")
})
