import type { SseEvent } from "./schema"

export interface SseParser {
  push(text: string): SseEvent[]
  end(): SseEvent[]
}

// Incremental text/event-stream parser following the WHATWG HTML event-stream rules.
export function createSseParser(): SseParser {
  let buffer = ""
  let started = false
  let data = ""
  let eventType = ""
  let lastEventId = ""
  let retry: number | undefined

  const reset = () => {
    data = ""
    eventType = ""
    retry = undefined
  }

  const processLine = (line: string, events: SseEvent[]) => {
    if (line === "") {
      if (data !== "") {
        events.push({
          event: eventType || "message",
          data: data.endsWith("\n") ? data.slice(0, -1) : data,
          id: lastEventId,
          ...(retry !== undefined && { retry }),
        })
      }
      reset()
      return
    }
    if (line.startsWith(":")) return
    const colon = line.indexOf(":")
    const field = colon < 0 ? line : line.slice(0, colon)
    let value = colon < 0 ? "" : line.slice(colon + 1)
    if (value.startsWith(" ")) value = value.slice(1)
    if (field === "event") eventType = value
    else if (field === "data") data += `${value}\n`
    else if (field === "id") {
      if (!value.includes("\0")) lastEventId = value
    } else if (field === "retry" && /^[0-9]+$/.test(value))
      retry = Number(value)
  }

  const drain = (final: boolean): SseEvent[] => {
    const events: SseEvent[] = []
    let start = 0
    let index = 0
    while (index < buffer.length) {
      const char = buffer[index]
      if (char !== "\n" && char !== "\r") {
        index++
        continue
      }
      // A trailing CR may be the first half of CRLF; wait for the next chunk.
      if (char === "\r" && index + 1 === buffer.length && !final) break
      processLine(buffer.slice(start, index), events)
      index += char === "\r" && buffer[index + 1] === "\n" ? 2 : 1
      start = index
    }
    buffer = buffer.slice(start)
    return events
  }

  return {
    push(text) {
      if (!started && text) {
        started = true
        if (text.startsWith("﻿")) text = text.slice(1)
      }
      buffer += text
      return drain(false)
    },
    end() {
      const events = drain(true)
      // An event without its terminating blank line is discarded.
      buffer = ""
      reset()
      return events
    },
  }
}

export function parseSseBody(text: string): SseEvent[] {
  const parser = createSseParser()
  return [...parser.push(text), ...parser.end()]
}
