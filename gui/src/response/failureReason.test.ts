import { expect, it } from "bun:test"
import type { Request } from "../../../src/schema"
import { substitute } from "../../../src/requests/substitute"
import { failureOf } from "./failureReason"

const request = (patch: Partial<Request>): Request => ({
  id: "ping",
  name: "Ping",
  method: "GET",
  url: "/",
  headers: {},
  params: [],
  timeout: 1000,
  ...patch,
})
// The message of noodle itself, without the name of its function, as serve.ts sends it.
function messageOf(patch: Partial<Request>) {
  try {
    substitute(request(patch), { name: "local", vars: {} })
  } catch (error) {
    return (error as Error).message.replace(/^[\w.]+: /, "")
  }
  throw new Error("The variable has a value")
}

it("finds the variable without a value, and what uses it", () => {
  const missing = (patch: Partial<Request>) =>
    failureOf(messageOf(patch)).missing
  expect(missing({ url: "$host/a" })).toEqual({
    name: "host",
    place: "The URL",
  })
  expect(missing({ auth: { type: "bearer", token: "$token" } })).toEqual({
    name: "token",
    place: "Auth",
  })
  const value = "$key"
  expect(missing({ headers: { "X-Key": { value, enabled: true } } })).toEqual({
    name: "key",
    place: "A header",
  })
  expect(
    missing({ params: [{ name: "q", value, enabled: true }] })?.place,
  ).toBe("A parameter")
  expect(missing({ body: value, bodyType: "xml" })?.place).toBe("The body")
})

it("says what happened to the connection, with its code apart", () => {
  expect(
    failureOf("fetch failed: connection refused by localhost:1 (ECONNREFUSED)"),
  ).toEqual({
    title: "Connection refused by localhost:1",
    code: "ECONNREFUSED",
  })
  expect(failureOf("fetch failed")).toEqual({ title: "Fetch failed" })
  expect(failureOf('path parameter ":id" has no value').title).toBe(
    'Path parameter ":id" has no value',
  )
})
