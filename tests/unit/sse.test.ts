import { describe, expect, it } from "bun:test"
import { createSseParser, parseSseBody } from "../../src/sse"

function chunked(text: string, size: number) {
  const parser = createSseParser()
  const events = []
  for (let index = 0; index < text.length; index += size)
    events.push(...parser.push(text.slice(index, index + size)))
  return [...events, ...parser.end()]
}

describe("parseSseBody", () => {
  it("dispatches events with defaults and joins multiline data", () => {
    expect(
      parseSseBody("data: one\ndata:two\n\nevent: tick\nid: 7\ndata: x\n\n"),
    ).toEqual([
      { event: "message", data: "one\ntwo", id: "" },
      { event: "tick", data: "x", id: "7" },
    ])
  })

  it("accepts LF, CR, and CRLF line endings", () => {
    const expected = [
      { event: "message", data: "a", id: "" },
      { event: "message", data: "b", id: "" },
    ]
    expect(parseSseBody("data: a\n\ndata: b\n\n")).toEqual(expected)
    expect(parseSseBody("data: a\r\rdata: b\r\r")).toEqual(expected)
    expect(parseSseBody("data: a\r\n\r\ndata: b\r\n\r\n")).toEqual(expected)
  })

  it("ignores comments and unknown fields, and strips one leading space", () => {
    expect(
      parseSseBody(": keepalive\nfoo: bar\ndata:  two spaces\n\n"),
    ).toEqual([{ event: "message", data: " two spaces", id: "" }])
  })

  it("treats a field without a colon as an empty value", () => {
    expect(parseSseBody("data\n\ndata\ndata\n\n")).toEqual([
      { event: "message", data: "", id: "" },
      { event: "message", data: "\n", id: "" },
    ])
  })

  it("does not dispatch blocks without data and resets the event type", () => {
    expect(parseSseBody("event: lonely\n\ndata: x\n\n")).toEqual([
      { event: "message", data: "x", id: "" },
    ])
  })

  it("keeps the last event id across events and ignores ids with NUL", () => {
    expect(
      parseSseBody(
        "id: 1\ndata: a\n\ndata: b\n\nid: 2\u0000\ndata: c\n\nid\ndata: d\n\n",
      ),
    ).toEqual([
      { event: "message", data: "a", id: "1" },
      { event: "message", data: "b", id: "1" },
      { event: "message", data: "c", id: "1" },
      { event: "message", data: "d", id: "" },
    ])
  })

  it("accepts only ASCII-digit retry values", () => {
    expect(
      parseSseBody(
        "retry: 1500\ndata: a\n\nretry: 1.5\ndata: b\n\nretry: x\ndata: c\n\n",
      ),
    ).toEqual([
      { event: "message", data: "a", id: "", retry: 1500 },
      { event: "message", data: "b", id: "" },
      { event: "message", data: "c", id: "" },
    ])
  })

  it("strips one leading BOM and discards an unterminated final event", () => {
    expect(parseSseBody("﻿data: a\n\ndata: tail")).toEqual([
      { event: "message", data: "a", id: "" },
    ])
    expect(parseSseBody("﻿﻿data: a\n\n")).toEqual([])
  })

  it("dispatches an event whose blank line ends in a final CR", () => {
    expect(parseSseBody("data: a\r\r")).toEqual([
      { event: "message", data: "a", id: "" },
    ])
  })
})

describe("createSseParser", () => {
  it("produces the same events at every chunk boundary", () => {
    const stream =
      "﻿: hi\r\nevent: tick\r\nid: 9\r\ndata: one\r\ndata: two\r\n\r\nretry: 10\rdata: b\r\rdata: c\n\n"
    const expected = parseSseBody(stream)
    expect(expected).toHaveLength(3)
    for (let size = 1; size <= stream.length; size++)
      expect(chunked(stream, size)).toEqual(expected)
  })

  it("waits for the LF after a CR at a chunk end", () => {
    const parser = createSseParser()
    expect(parser.push("data: a\r\n\r")).toEqual([])
    expect(parser.push("\ndata: b\r\n")).toEqual([
      { event: "message", data: "a", id: "" },
    ])
    expect(parser.push("\r\n")).toEqual([
      { event: "message", data: "b", id: "" },
    ])
  })
})
