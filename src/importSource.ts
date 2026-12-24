import { createProxyFetcher, proxyForUrl, type ProxyPolicy } from "./proxy"
import { connectionFailureReason } from "./requests/connectionFailure"
import {
  ACCEPT_ENCODING,
  decodeBody,
  parseContentEncoding,
} from "./requests/contentEncoding"
import { transport } from "./requests/httpTransport"

const TIMEOUT_SECONDS = 30
const MAX_BYTES = 20 * 1024 * 1024
const MAX_REDIRECTS = 5

export function isImportUrl(source: string): boolean {
  return /^https?:\/\//i.test(source)
}

// For a URL that was downloaded, so its credentials are known to decode.
export function importUrlSecrets(source: string): string[] {
  const { username, password, search, searchParams } = new URL(source)
  const pairs = search.slice(1).split("&")
  const values = [
    username,
    password,
    ...pairs.map((pair) => pair.slice(pair.indexOf("=") + 1)),
  ]
  return [
    ...pairs,
    ...[
      ...values,
      decodeURIComponent(username),
      decodeURIComponent(password),
      ...searchParams.values(),
      // A short value such as "2" would blank out unrelated text.
    ].filter((value) => value.length > 3),
  ].filter(Boolean)
}

// Errors name the URL without credentials, query, or fragment, and drop the
// original error, which can hold any of them. documentUrl is equally safe.
export async function downloadImportSource(
  source: string,
  policy: ProxyPolicy,
  cancel?: AbortSignal,
): Promise<{ content: string; documentUrl: string }> {
  if (!URL.canParse(source)) throw new Error("invalid import URL")
  let url = new URL(source)
  const timeout = AbortSignal.timeout(TIMEOUT_SECONDS * 1000)
  const stop = new AbortController()
  const signal = AbortSignal.any([
    timeout,
    stop.signal,
    ...(cancel ? [cancel] : []),
  ])
  const fetcher = createProxyFetcher(policy, (input, init) =>
    transport.fetch(String(input), init),
  )

  try {
    for (let redirects = 0; ; redirects++) {
      const documentUrl = url.origin + url.pathname
      const failure = (reason: string) =>
        new Error(`cannot download ${documentUrl}: ${reason}`)
      const proxied = proxyForUrl(policy, url.href).kind === "proxy"
      const networkFailure = (error: unknown) => {
        if (cancel?.aborted) return cancel.reason
        if (timeout.aborted)
          return failure(`timed out after ${TIMEOUT_SECONDS} seconds`)
        return failure(
          connectionFailureReason(error, url.href, proxied) ?? "request failed",
        )
      }

      let response: Response
      try {
        response = await fetcher(url, {
          signal,
          headers: { "accept-encoding": ACCEPT_ENCODING },
        })
      } catch (error) {
        throw networkFailure(error)
      }

      const location = response.headers.get("location")
      if ([301, 302, 303, 307, 308].includes(response.status) && location) {
        void response.body?.cancel().catch(() => {})
        if (redirects === MAX_REDIRECTS)
          throw failure(`more than ${MAX_REDIRECTS} redirects`)
        if (!URL.canParse(location, url.href))
          throw failure("invalid redirect location")
        const next = new URL(location, url)
        if (next.protocol !== "http:" && next.protocol !== "https:")
          throw failure("redirect to an unsupported URL scheme")
        if (url.protocol === "https:" && next.protocol === "http:")
          throw failure("refusing a redirect from HTTPS to HTTP")
        const sameOrigin = next.origin === url.origin
        next.username = sameOrigin ? url.username : ""
        next.password = sameOrigin ? url.password : ""
        url = next
        continue
      }
      if (!response.ok) {
        throw failure(`HTTP ${response.status}`)
      }

      const encodings = parseContentEncoding(
        response.headers.get("content-encoding"),
      )
      if (!encodings) {
        throw failure("unsupported Content-Encoding")
      }
      const chunks: Uint8Array[] = []
      let size = 0
      try {
        if (response.body)
          for await (const chunk of decodeBody(response.body, encodings)) {
            // Decoding can outlast the network read, which no longer sees the abort.
            signal.throwIfAborted()
            size += chunk.byteLength
            if (size > MAX_BYTES) break
            chunks.push(chunk)
          }
        signal.throwIfAborted()
      } catch (error) {
        throw networkFailure(error)
      }
      if (size > MAX_BYTES)
        throw failure(`larger than ${MAX_BYTES / 1024 / 1024} MiB`)
      const content = Buffer.concat(chunks).toString("utf8")
      if (!content.trim()) throw failure("the response body is empty")
      return { content, documentUrl }
    }
  } catch (error) {
    // A stalled connection would otherwise stay open until the timeout.
    stop.abort()
    throw error
  }
}
