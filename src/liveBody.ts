import { STREAM_EVENT_LIMIT, STREAM_RETAIN_LIMIT } from "./executionBounds"
import type { BodyProgress } from "./requests/send"
import { classifyResponseBody, parsedResponseContentType } from "./responseBody"
import type { SseEvent } from "./schema"

/** Live updates start every 100 ms and slow to 1 s as the text grows, bounding the cost of showing them. */
export const livePublishMs = (textLength: number) =>
  Math.min(1000, 100 + Math.floor(textLength / 10_000))

/**
 * Returns what each progress report adds to the live view of a body. The text is
 * undefined for a binary body, and until the kind of the body is known.
 */
export function createLiveBody() {
  let decoder: TextDecoder | undefined
  let textDecided = false
  let ended = false
  let eventCount = 0
  return (progress: BodyProgress): { text?: string; events: SseEvent[] } => {
    // Classify like the settled response: by a usable Content-Type at once,
    // otherwise by sniffing the first bytes as a stream prefix.
    if (
      !textDecided &&
      (progress.chunk.byteLength || parsedResponseContentType(progress.headers))
    ) {
      textDecided = true
      if (
        classifyResponseBody(progress.chunk, progress.headers, true) === "text"
      )
        decoder = new TextDecoder()
    }
    let text = decoder && ""
    // Live text keeps at most STREAM_RETAIN_LIMIT bytes, also for responses the
    // transport does not cap (with Content-Length). The settled response replaces it.
    const room =
      STREAM_RETAIN_LIMIT - (progress.bytes - progress.chunk.byteLength)
    if (decoder && !ended && room > 0) {
      const chunk = progress.chunk.subarray(0, room)
      if (chunk.byteLength) text += decoder.decode(chunk, { stream: true })
      // Retention ends here, so bytes held for an incomplete sequence are flushed.
      if (progress.truncated || progress.chunk.byteLength >= room)
        text += decoder.decode()
    }
    // A chunk that reaches a cap also reports events the response does not retain.
    const events =
      progress.events && !ended
        ? progress.events.slice(
            0,
            Math.min(
              progress.retainedEvents ?? progress.events.length,
              STREAM_EVENT_LIMIT - eventCount,
            ),
          )
        : []
    eventCount += events.length
    ended = progress.truncated
    return { text, events }
  }
}
