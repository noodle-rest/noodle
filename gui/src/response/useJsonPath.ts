import { useEffect, useMemo, useState } from "react"
import { isNdjsonResponse, parseNdjsonBody } from "../../../src/ndjson"
import {
  parseResponseBody,
  queryParsedResponseBody,
} from "../../../src/ui/responseQuery"
import type { ShownResponse } from "./bodyView"

/** The JSONPath filter of a JSON body, like in the terminal app. */
export interface BodyQuery {
  /** Undefined while the filter is closed. */
  path?: string
  setPath: (path?: string) => void
  /** What it found, as JSON; without it, the whole body shows. */
  text?: string
  matches?: number
  error?: string
}

/** A pause in typing, before a large body is searched. */
const PAUSE_MS = 150

/** The values of a body. NDJSON is a list of its valid lines. */
export function parseForQuery(
  body: string,
  headers: Record<string, string>,
  isPart: boolean,
): ReturnType<typeof parseResponseBody> {
  if (!isNdjsonResponse(headers)) return parseResponseBody(body)
  const values = parseNdjsonBody(body, isPart).flatMap((item) =>
    "invalid" in item ? [] : [item.value],
  )
  // Its numbers keep their source text, which JSONPath cannot compare.
  return parseResponseBody(JSON.stringify(values))
}

export function useJsonPath(
  /** The response whose text shows, if any. */
  response: ShownResponse | undefined,
  /** Only a part of the body arrived. */
  isPart: boolean,
): BodyQuery | undefined {
  const { body = "", headers } = response ?? {}
  const [typed, setTyped] = useState<{ of?: object; path?: string }>({})
  /** Another response starts without a filter. */
  const path = headers && typed.of === headers ? typed.path : undefined
  const [paused, setPaused] = useState<{ of?: object; path?: string }>({})
  useEffect(() => {
    const timer = setTimeout(
      () => setPaused({ of: headers, path: path?.trim() }),
      PAUSE_MS,
    )
    return () => clearTimeout(timer)
  }, [path, headers])
  const wanted = paused.of === headers ? paused.path : undefined
  const isOpen = path !== undefined
  const parsed = useMemo(
    () => (isOpen ? parseForQuery(body, headers!, isPart) : undefined),
    [isOpen, body, headers, isPart],
  )
  const result = useMemo(
    () =>
      path?.trim() && wanted && parsed?.kind === "success"
        ? queryParsedResponseBody(parsed.value, wanted)
        : undefined,
    [!path?.trim(), parsed, wanted],
  )
  // A line of NDJSON can also be a number, or not valid.
  const isJson = isNdjsonResponse(headers ?? {})
    ? !!body.trim()
    : /^\s*[[{]/.test(body)
  if (!headers || !isJson) return
  return {
    path,
    setPath: (path) => setTyped({ of: headers, path }),
    ...(result?.kind === "success" && {
      text: result.body,
      matches: result.matchCount,
    }),
    error:
      parsed?.kind === "invalid-json"
        ? "Not valid JSON"
        : result?.kind === "invalid-expression"
          ? "Invalid JSONPath"
          : undefined,
  }
}
