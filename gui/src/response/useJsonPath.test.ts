import { expect, it } from "bun:test"
import { queryParsedResponseBody } from "../../../src/ui/responseQuery"
import { parseForQuery } from "./useJsonPath"

const ndjson = { "content-type": "application/x-ndjson" }

it("searches the valid lines of NDJSON as a list", () => {
  const body = '{"id":1}\n{"id":\n{"id":3.0}\n{"id":4'
  const parsed = parseForQuery(body, ndjson, true)
  if (parsed.kind !== "success") throw new Error(parsed.message)
  expect(queryParsedResponseBody(parsed.value, "$[?(@.id>1)].id")).toEqual({
    kind: "success",
    body: "[\n  3\n]",
    matchCount: 1,
  })
  expect(parseForQuery("[log] text", {}, false).kind).toBe("invalid-json")
})
