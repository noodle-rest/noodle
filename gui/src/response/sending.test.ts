import { expect, it } from "bun:test"
import type { ServeEvent } from "../../../src/app/serve"
import { receive } from "./sending"

const report = (more: Partial<ServeEvent>): ServeEvent => ({
  event: "progress",
  id: 1,
  bytes: 0,
  size: 0,
  events: [],
  truncated: false,
  ...more,
})
const event = (data: string) => ({ event: "message", data, id: "" })

it("joins the parts of a response", () => {
  const head = {
    status: 200,
    statusText: "OK",
    headers: { "content-type": "text/event-stream" },
    contentType: "text/event-stream",
  }
  const started = receive({ id: 1, start: 0 }, report({ head, text: "" }))
  expect(started.response).toMatchObject({ ...head, body: "", size: 0 })
  const first = receive(
    started,
    report({ bytes: 9, size: 9, text: "data: 1\n\n", events: [event("1")] }),
  )
  const second = receive(
    first,
    report({ bytes: 18, size: 18, text: "data: 2\n\n", events: [event("2")] }),
  )
  expect(second.response).toMatchObject({
    body: "data: 1\n\ndata: 2\n\n",
    size: 18,
    events: [event("1"), event("2")],
  })
  // React can apply an update twice.
  expect(first.response!.events).toEqual([event("1")])
})

it("keeps the size of what is shown after the limit", () => {
  const response = receive(
    { id: 1, start: 0 },
    report({
      head: { status: 200, statusText: "", headers: {}, contentType: "" },
      bytes: 10,
      size: 10,
      truncated: true,
    }),
  )
  const later = receive(
    response,
    report({ bytes: 50, size: 10, truncated: true }),
  )
  expect(later.bytes).toBe(50)
  expect(later.response).toMatchObject({ size: 10, bodyTruncated: true })
})
