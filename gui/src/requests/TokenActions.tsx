import { Check, Copy, RotateCw, Trash2 } from "lucide-react"
import { useEffect, useState } from "react"
import type { Token } from "./useToken"

const MINUTE = 60_000

/** How long a token still works, as people say it. */
export function expiry(expiresAt: number | undefined, now: number) {
  if (expiresAt === undefined) return "Token ready"
  const minutes = Math.floor((expiresAt - now) / MINUTE)
  if (expiresAt <= now) return "Expired"
  if (minutes < 1) return "Expires in less than 1 min"
  if (minutes < 120) return `Expires in ${minutes} min`
  const hours = Math.floor(minutes / 60)
  return hours < 48
    ? `Expires in ${hours} h`
    : `Expires in ${Math.floor(hours / 24)} days`
}

/**
 * The OAuth 2 token, beside the type of the auth. The keyboard has its commands in
 * the palette, so that Enter on this row still opens the types.
 */
export function TokenActions({ token }: { token: Token }) {
  const { status, fetching, error } = token
  const found = status?.token
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!found) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 5000)
    return () => clearInterval(timer)
  }, [found])
  const text = (label: string, onClick: () => void) => (
    <button type="button" className="text" tabIndex={-1} onClick={onClick}>
      {label}
    </button>
  )
  const icon = (label: string, Icon: typeof Copy, onClick: () => void) => (
    <button
      type="button"
      className="icon-button"
      tabIndex={-1}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Icon size={14} />
    </button>
  )
  if (fetching)
    return (
      <>
        <span className="token" role="status">
          <span className="spinner" />
          <span>
            {status?.inBrowser ? "Waiting for your browser" : "Getting a token"}
          </span>
        </span>
        {text("Cancel", token.cancel)}
      </>
    )
  if (!token.known && !error) return null
  const label = found && expiry(found.expiresAt, now)
  return (
    <>
      {error && (
        <p className="error body-problem" role="status" title={error}>
          {error}
        </p>
      )}
      {!found ? (
        text("Get token", () => void token.get())
      ) : (
        <>
          {!error && (
            <span
              className={label === "Expired" ? "token warning" : "token"}
              title={
                label === "Expired" ? "The next send gets a new one" : undefined
              }
            >
              <span>
                {label}
                {found.sessionOnly && ", only for this session"}
              </span>
            </span>
          )}
          {icon(
            token.copied ? "Copied" : "Copy token",
            token.copied ? Check : Copy,
            token.copy,
          )}
          {icon("Get a new token", RotateCw, () => void token.get())}
          {icon("Clear token", Trash2, token.clear)}
        </>
      )}
    </>
  )
}
