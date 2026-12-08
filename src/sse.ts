import type { SseEvent } from "./schema"

export interface SseParser {
  push(text: string): SseEvent[]
}

// Incremental text/event-stream parser following the WHATWG HTML event-stream rules.
// Work is linear in the input: only new text is scanned. A line or event data longer
// than maxLength characters is discarded, which bounds memory for hostile streams.
export function createSseParser(maxLength = Infinity): SseParser {
  const pending: string[] = []
  let pendingLength = 0
  let discardingLine = false
  // The first characters of the current line, enough to name its field when
  // the rest of the line is discarded.
  let lineHead = ""
  let skipLf = false
  let started = false
  let data = ""
  let oversized = false
  let eventType = ""
  let lastEventId = ""
  let retry: number | undefined

  const processLine = (line: string, events: SseEvent[]) => {
    if (line === "") {
      if (data !== "" && !oversized) {
        events.push({
          event: eventType || "message",
          data: data.endsWith("\n") ? data.slice(0, -1) : data,
          id: lastEventId,
          ...(retry !== undefined && { retry }),
        })
        // A retry sent without an event is reported on the next dispatched event.
        retry = undefined
      }
      data = ""
      oversized = false
      eventType = ""
      return
    }
    if (line.startsWith(":")) return
    const colon = line.indexOf(":")
    const field = colon < 0 ? line : line.slice(0, colon)
    let value = colon < 0 ? "" : line.slice(colon + 1)
    if (value.startsWith(" ")) value = value.slice(1)
    if (field === "event") eventType = value
    else if (field === "data") {
      if (oversized) return
      data += `${value}\n`
      if (data.length > maxLength) {
        oversized = true
        data = ""
      }
    } else if (field === "id") {
      if (!value.includes("\0")) lastEventId = value
    } else if (field === "retry" && /^[0-9]+$/.test(value))
      retry = Number(value)
  }

  const appendPending = (text: string) => {
    if (discardingLine || !text) return
    if (lineHead.length < 6) lineHead += text.slice(0, 6 - lineHead.length)
    pending.push(text)
    pendingLength += text.length
    if (pendingLength > maxLength) {
      discardingLine = true
      pending.length = 0
      pendingLength = 0
    }
  }

  return {
    push(text) {
      if (!started && text) {
        started = true
        if (text.startsWith("﻿")) text = text.slice(1)
      }
      const events: SseEvent[] = []
      const terminator = /[\r\n]/g
      let index = 0
      while (index < text.length) {
        // CR already ended the previous line; a following LF completes CRLF.
        if (skipLf) {
          skipLf = false
          if (text[index] === "\n") {
            index++
            continue
          }
        }
        terminator.lastIndex = index
        const match = terminator.exec(text)
        if (!match) {
          appendPending(text.slice(index))
          break
        }
        const end = match.index
        appendPending(text.slice(index, end))
        // A discarded data, event, or id line changes its event, so that event
        // is dropped too; discarded comments and other fields are ignored.
        if (discardingLine) {
          discardingLine = false
          if (/^(?:data|event|id):/.test(lineHead)) oversized = true
        } else processLine(pending.join(""), events)
        pending.length = 0
        pendingLength = 0
        lineHead = ""
        index = end + 1
        if (text[end] === "\r") skipLf = true
      }
      return events
    },
  }
}

// An event without its terminating blank line is never dispatched.
export function parseSseBody(text: string): SseEvent[] {
  return createSseParser().push(text)
}
