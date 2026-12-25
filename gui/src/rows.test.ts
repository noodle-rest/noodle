import { expect, it } from "bun:test"
import { duplicateNames, headersToRows, rowsToHeaders } from "./rows"

it("converts headers to rows and back", () => {
  const headers = {
    Accept: { value: "*/*", enabled: true },
    "X-Off": { value: "1", enabled: false },
  }
  expect(rowsToHeaders(headersToRows(headers))).toEqual(headers)
})

it("finds names that a header mapping cannot hold twice", () => {
  const rows = ["A", "B", "A", "", ""].map((name) => ({
    name,
    value: "",
    enabled: true,
  }))
  expect([...duplicateNames(rows)]).toEqual(["A"])
})
