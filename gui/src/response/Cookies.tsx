import type { SendResult } from "../backend/noodle"
import { HeaderTable, tableText, type Group } from "./HeaderTable"

type Response = NonNullable<SendResult["response"]>

const cookieGroups = ({
  sentCookies = [],
  cookies = [],
}: Response): Group[] => [
  {
    title: "Received",
    headers: cookies.map((cookie) => ({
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
    })),
  },
  {
    title: "Sent",
    headers: sentCookies.map(({ name, value }) => ({ key: name, value })),
  },
]

export const cookiesText = (response: Response) =>
  tableText(cookieGroups(response), "=")

export function Cookies({ response }: { response: Response }) {
  const groups = cookieGroups(response).filter(({ headers }) => headers.length)
  if (!groups.length)
    return <p className="empty">No cookies were sent or received.</p>
  return (
    <div className="scroll names" tabIndex={-1}>
      {groups.map((group) => (
        <HeaderTable key={group.title} {...group} />
      ))}
    </div>
  )
}
