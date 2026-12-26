import { URL_PATH_TOKEN_RE } from "../../../src/requests/pathParams"
import { variableReferences } from "../../../src/variableReference"

export interface UrlPart {
  text: string
  kind: "text" | "variable" | "path" | "query"
}

/** Splits a URL into the parts that the address bar colors. */
export function urlParts(url: string): UrlPart[] {
  const queryAt = url.includes("?") ? url.indexOf("?") : url.length
  const marks = [
    ...variableReferences(url).map(({ start, end }) => ({
      start,
      end,
      kind: "variable" as const,
    })),
    ...[...url.slice(0, queryAt).matchAll(URL_PATH_TOKEN_RE)].map((match) => {
      const end = match.index + match[0].length
      return {
        start: end - match[1]!.length - 1,
        end,
        kind: "path" as const,
      }
    }),
  ].sort((a, b) => a.start - b.start)

  const parts: UrlPart[] = []
  const plain = (start: number, end: number) => {
    const split = Math.min(Math.max(queryAt, start), end)
    if (split > start)
      parts.push({ text: url.slice(start, split), kind: "text" })
    if (end > split) parts.push({ text: url.slice(split, end), kind: "query" })
  }
  let at = 0
  for (const { start, end, kind } of marks) {
    plain(at, start)
    parts.push({ text: url.slice(start, end), kind })
    at = end
  }
  plain(at, url.length)
  return parts
}
