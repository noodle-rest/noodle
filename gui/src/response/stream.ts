import { STREAM_EVENT_LIMIT } from "../../../src/executionBounds"
import { createNdjsonParser, isNdjsonResponse } from "../../../src/ndjson"
import { responseContentType } from "../../../src/responseBody"
import type { SseEvent } from "../../../src/schema"

/** Whether a response is a list of messages: events, or lines of JSON. */
export const isStream = (headers: Record<string, string>) =>
  responseContentType(headers) === "text/event-stream" ||
  isNdjsonResponse(headers)

export interface JsonLine {
  line: number
  data: string
  /** Why it is not valid JSON. */
  error?: string
}
export type Message = SseEvent | JsonLine

/** Reads the lines of a growing NDJSON body; each call only reads what is new. */
export function createLineReader() {
  const parser = createNdjsonParser()
  let at = 0
  let lines: JsonLine[] = []
  /** Without `complete`, the last line waits for its end. */
  return (body: string, complete: boolean): JsonLine[] => {
    const end = complete ? body.length : body.lastIndexOf("\n") + 1
    if (end <= at) return lines
    const added: JsonLine[] = []
    for (const data of body.slice(at, end).replace(/\n$/, "").split("\n")) {
      if (lines.length + added.length >= STREAM_EVENT_LIMIT) break
      const [item] = parser.push(`${data}\n`)
      if (item)
        added.push({
          line: item.line,
          data: data.trimEnd(),
          ...("invalid" in item && { error: item.error }),
        })
    }
    at = end
    // A new list, so that React sees the change.
    return (lines = [...lines, ...added])
  }
}

/** The places of the messages that contain the text, in their name, id, or data. */
export function matching(messages: readonly Message[], text: string): number[] {
  const needle = text.trim().toLowerCase()
  const contains = (value: string) => value.toLowerCase().includes(needle)
  // Every event repeats the last id, which can be long.
  let id = ""
  let idContains = false
  return messages.flatMap((message, index) => {
    if (contains(message.data)) return [index]
    if ("line" in message) return []
    if (message.id !== id) {
      id = message.id
      idContains = contains(id)
    }
    return idContains || contains(message.event) ? [index] : []
  })
}

/** The height of a closed row, with its line; --row in stream.css. */
export const ROW = 37

/** Rows that are open, in order: their place, and the height of what they show. */
export type OpenRows = readonly (readonly [row: number, height: number])[]

/** Where a row starts. */
export const topOf = (row: number, open: OpenRows, size = ROW) =>
  open.reduce(
    (top, [at, height]) => (at < row ? top + height : top),
    row * size,
  )

/** The row at a height; past the last one for a height below the list. */
export function rowAt(y: number, open: OpenRows, size = ROW): number {
  let above = 0
  for (const [row, height] of open) {
    const top = row * size + above
    if (y < top + size) break
    if (y < top + size + height) return row
    above += height
  }
  return Math.max(0, Math.floor((y - above) / size))
}
