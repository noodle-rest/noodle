import { expect, it } from "bun:test"
import type { Request } from "../../src/schema"
import { requestTabContent } from "../../src/ui/requestTabContent"

const request: Request = {
  id: "ping",
  name: "Ping",
  method: "GET",
  url: "https://example.com",
  timeout: 0,
  headers: {},
  params: [],
}

it("marks auth only when the request sends its own", () => {
  const marked = (auth: Request["auth"]) =>
    requestTabContent({ ...request, auth }).auth
  expect(marked(undefined)).toBe(false)
  expect(marked({ type: "inherit" })).toBe(false)
  expect(marked({ type: "none" })).toBe(false)
  expect(marked({ type: "bearer", token: "$token" })).toBe(true)
})

it("does not mark a body that the type none keeps from being sent", () => {
  const body = "{}"
  expect(requestTabContent({ ...request, body }).body).toBe(true)
  expect(requestTabContent({ ...request, body, bodyType: "none" }).body).toBe(
    false,
  )
})
