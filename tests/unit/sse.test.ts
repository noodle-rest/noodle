import { describe, expect, it } from "bun:test"
import { createSseParser, parseSseBody } from "../../src/sse"

function chunked(text: string, size: number) {
  const parser = createSseParser()
  const events = []
  for (let index = 0; index < text.length; index += size)
    events.push(...parser.push(text.slice(index, index + size)))
  return events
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

  it("treats a CR at a chunk end as a line end and joins a following LF", () => {
    const parser = createSseParser()
    expect(parser.push("data: a\r\n\r")).toEqual([
      { event: "message", data: "a", id: "" },
    ])
    expect(parser.push("\ndata: b\r")).toEqual([])
    expect(parser.push("\r")).toEqual([{ event: "message", data: "b", id: "" }])
  })

  it("discards lines and event data longer than the limit", () => {
    const parser = createSseParser(10)
    expect(parser.push(`data: ${"x".repeat(5)}`)).toEqual([])
    expect(parser.push(`${"x".repeat(20)}\n\ndata: ok\n\n`)).toEqual([
      { event: "message", data: "ok", id: "" },
    ])
    expect(parser.push("data: 12345\ndata: 67890\n\ndata: ok\n\n")).toEqual([
      { event: "message", data: "ok", id: "" },
    ])
  })

  it("drops the whole event when one of its lines is discarded", () => {
    const parser = createSseParser(10)
    expect(
      parser.push("data: ok\ndata: 12345678901\n\ndata: next\n\n"),
    ).toEqual([{ event: "message", data: "next", id: "" }])
  })

  it("keeps the event when a discarded line is a comment or another field", () => {
    const parser = createSseParser(10)
    expect(
      parser.push(`data: a\n:${"x".repeat(20)}\nfoo: ${"y".repeat(20)}\n\n`),
    ).toEqual([{ event: "message", data: "a", id: "" }])
  })

  it("reports a retry sent without an event on the next event", () => {
    expect(parseSseBody("retry: 5000\n\ndata: a\n\ndata: b\n\n")).toEqual([
      { event: "message", data: "a", id: "", retry: 5000 },
      { event: "message", data: "b", id: "" },
    ])
  })

  it("scans long unterminated lines in linear time", () => {
    const parser = createSseParser()
    const chunk = "x".repeat(64 * 1024)
    const started = performance.now()
    for (let index = 0; index < 256; index++) parser.push(chunk)
    // 16 MiB took about two seconds with the earlier quadratic rescan.
    expect(performance.now() - started).toBeLessThan(500)
  })
})
