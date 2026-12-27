import { expect, it } from "bun:test"
import { parseVisualBody } from "../../../src/ui/responseVisual"
import { valueClass, valueText, visualRows } from "./visualRows"

function open(body: string) {
  const parsed = parseVisualBody(body)
  if (parsed.kind !== "success") throw new Error(parsed.message)
  return parsed.root
}
const users = open(
  '{"users":[{"id":1,"name":"Ada","tags":["x"],"more":2},{"id":2,"name":"Bob"},7],"total":1.0}',
)
const none = new Map<number, boolean>()
const labels = (rows: { node: { label: string }; depth: number }[]) =>
  rows.map(({ node, depth }) => `${depth} ${node.label}`)

it("shows what is open, with the first fields of the items of a list", () => {
  const list = users.children[0]!
  const { rows } = visualRows(users, new Set([users.id, list.id]), "", none)
  expect(labels(rows)).toEqual([
    "0 Response",
    "1 users",
    "2 [0]",
    "2 [1]",
    "2 [2]",
    "1 total",
  ])
  expect(rows[2]!.cells).toEqual([
    { label: "id", value: "1" },
    { label: "name", value: '"Ada"' },
    { label: "tags", value: "[1 items]" },
  ])
  expect(rows[4]!.cells).toBeUndefined()
  // Numbers stay as the server wrote them.
  expect(rows[5]!.node.value).toBe("1.0")
})

it("opens the way to what the filter finds, unless the user closes it", () => {
  const found = visualRows(users, new Set([users.id]), "bob", none)
  expect(labels(found.rows)).toEqual([
    "0 Response",
    "1 users",
    "2 [1]",
    "3 id",
    "3 name",
    "1 total",
  ])
  expect(found.rows[1]!.kept).toBe(1)
  expect(found.matches).toBe(1)
  const list = users.children[0]!
  const closed = visualRows(
    users,
    new Set(),
    "bob",
    new Map([[list.id, false]]),
  )
  expect(labels(closed.rows)).toEqual(["0 Response", "1 users", "1 total"])
  expect(visualRows(users, new Set(), "gone", none).rows).toEqual([])
})

it("reads a value without the quotes of JSON", () => {
  const [text] = open('["a\\nb"]').children
  expect(valueText(text!, true)).toBe("a\nb")
  const [element] = open("<a>12</a>").children
  expect(valueText(element!.children[0]!, false)).toBe("12")
  expect(
    ['"1"', "-1.5", "null", "{2 fields}"].map((it) => valueClass(it, true)),
  ).toEqual(["tok-string", "tok-number", "tok-bool", undefined])
  expect(valueClass("12", false)).toBeUndefined()
})
