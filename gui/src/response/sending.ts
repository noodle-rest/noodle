import type { ServeEvent } from "../../../src/app/serve"
import { STREAM_RETAIN_LIMIT } from "../../../src/executionBounds"
import type { SendResult } from "../backend/noodle"

/** A request on its way, with what already arrived of its response. */
export interface Sending {
  id: number
  /** When it was sent, for the clock. */
  start: number
  /** How much arrived, also after the limit of what is kept. */
  bytes?: number
  response?: NonNullable<SendResult["response"]>
}

/** Adds what a report brings, so that a response shows before it is complete. */
export function receive(
  { id, start, response }: Sending,
  { head, bytes, text, events, truncated }: ServeEvent,
): Sending {
  const before = response ?? (head && { ...head, body: "", timeMs: 0, size: 0 })
  if (!before) return { id, start, bytes }
  return {
    id,
    start,
    bytes,
    response: {
      ...before,
      body: before.body + (text ?? ""),
      events: events.length
        ? [...(before.events ?? []), ...events]
        : before.events,
      size: before.bodyTruncated
        ? before.size
        : Math.min(bytes, STREAM_RETAIN_LIMIT),
      bodyTruncated: truncated,
    },
  }
}
