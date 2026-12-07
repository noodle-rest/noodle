import type { NetworkEvent, Request, Response, SseEvent } from "../schema"
import type { ResponseExecutionResults } from "../executionResults"

// Live body progress after response headers arrive; text is set only for textual content types.
export interface SendStream {
  status: number
  statusText: string
  headers: Record<string, string>
  bytes: number
  text?: string
  events?: SseEvent[]
  truncated: boolean
}

export type SendState =
  | { status: "idle" }
  | {
      status: "sending"
      request: Request
      network: NetworkEvent[]
      stream?: SendStream
    }
  | {
      status: "done"
      requestId?: string
      response: Response
      execution?: ResponseExecutionResults
      cancelled?: true
    }
  | {
      status: "error"
      request: Request
      error: Error
      execution?: ResponseExecutionResults
    }

export function startSend(state: SendState, req: Request): SendState {
  if (state.status === "sending") return state
  return { status: "sending", request: req, network: [] }
}

export function finishSend(
  _state: SendState,
  req: Request,
  res: Response,
  execution?: ResponseExecutionResults,
): SendState {
  return { status: "done", requestId: req.id, response: res, execution }
}

export function failSend(
  _state: SendState,
  req: Request,
  error: Error,
  execution?: ResponseExecutionResults,
): SendState {
  return { status: "error", request: req, error, execution }
}
