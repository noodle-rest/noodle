import type { SendResult } from "../backend/noodle"
import { HeaderTable } from "./HeaderTable"

export function Cookies({
  response,
}: {
  response: NonNullable<SendResult["response"]>
}) {
  const { sentCookies = [], cookies = [] } = response
  if (!sentCookies.length && !cookies.length)
    return <p className="empty">No cookies were sent or received.</p>
  return (
    <div className="scroll names" tabIndex={-1}>
      {cookies.length > 0 && (
        <HeaderTable
          title="Received"
          headers={cookies.map((cookie) => ({
            key: cookie.name,
            value: [
              cookie.value,
              cookie.domain && `Domain=${cookie.domain}`,
              cookie.path && `Path=${cookie.path}`,
              cookie.expires && `Expires=${cookie.expires}`,
              cookie.secure && "Secure",
              cookie.httpOnly && "HttpOnly",
              cookie.sameSite && `SameSite=${cookie.sameSite}`,
            ]
              .filter(Boolean)
              .join("; "),
          }))}
        />
      )}
      {sentCookies.length > 0 && (
        <HeaderTable
          title="Sent"
          headers={sentCookies.map(({ name, value }) => ({ key: name, value }))}
        />
      )}
    </div>
  )
}
