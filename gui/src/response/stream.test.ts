import { expect, it } from "bun:test"
import { createLineReader, matching, ROW, rowAt, topOf } from "./stream"

it("reads each line of a growing body once, and the last one at the end", () => {
  const read = createLineReader()
  expect(read('{"a":1}\r\n{"b"', false)).toEqual([{ line: 1, data: '{"a":1}' }])
  const body = '{"a":1}\r\n{"b":}\n\n[3]'
  const second = read(body, false)
  expect(second).toMatchObject([
    { line: 1 },
    { line: 2, data: '{"b":}', error: expect.any(String) },
  ])
  // The same list while nothing changes.
  expect(read(body, false)).toBe(second)
  expect(read(body, true).at(-1)).toEqual({ line: 4, data: "[3]" })
  expect(read(body, true)).toHaveLength(3)
})

it("finds messages by name, id, and data", () => {
  const events = [
    { event: "Status", id: "7", data: "cooking" },
    { event: "message", id: "8", data: "On its way" },
  ]
  expect(matching(events, "status")).toEqual([0])
  expect(matching(events, "8")).toEqual([1])
  expect(matching(events, " WAY ")).toEqual([1])
  // An id that events repeat, and one that comes back.
  const ids = ["", "a", "a", "b", "a"].map((id) => ({
    event: "message",
    id,
    data: "-",
  }))
  expect(matching(ids, "a")).toEqual([0, 1, 2, 3, 4])
  expect(matching(ids, "b")).toEqual([3])
  expect(matching([{ line: 1, data: "[1]" }], "1")).toEqual([0])
  expect(matching(events, "gone")).toEqual([])
})

it("places the rows around open ones", () => {
  const open = [
    [1, 100],
    [3, 50],
  ] as const
  expect([0, 1, 2, 3, 4].map((row) => topOf(row, open))).toEqual([
    0,
    ROW,
    2 * ROW + 100,
    3 * ROW + 100,
    4 * ROW + 150,
  ])
  for (const row of [0, 1, 2, 3, 4, 9]) {
    expect(rowAt(topOf(row, open), open)).toBe(row)
    expect(rowAt(topOf(row + 1, open) - 1, open)).toBe(row)
  }
})
