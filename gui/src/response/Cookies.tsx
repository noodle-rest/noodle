import { Fragment, useState, type ReactNode } from "react"
import type { SendResult } from "../backend/noodle"
import { Message } from "../components/Message"
import {
  cookieExtras,
  cookieFacts,
  isDeleted,
  valueBefore,
} from "../cookies/cookies"
import { tableText } from "./HeaderTable"

type Response = NonNullable<SendResult["response"]>

/** The cookies as text, with their attributes as a server writes them. */
export const cookiesText = ({ sentCookies = [], cookies = [] }: Response) =>
  tableText(
    [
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
    ],
    "=",
  )

/** What went wrong with the jar, also for a request without a response. */
export function JarProblem({
  problem,
  onOpenJar,
}: {
  problem: NonNullable<SendResult["cookieProblem"]>
  onOpenJar: () => void
}) {
  const openJar = (
    <button className="btn" onClick={onOpenJar}>
      Open the jar
    </button>
  )
  return problem === "unread" ? (
    <Message warning title="Sent without the cookie jar" actions={openJar}>
      The saved cookies cannot be read, so none were sent.
    </Message>
  ) : problem === "unsaved" ? (
    <Message title="These cookies were not saved" actions={openJar}>
      The file of the jar cannot be written. The next request is sent without
      them.
    </Message>
  ) : (
    <Message warning title="Saved without encryption" actions={openJar}>
      The system keychain is not available.
    </Message>
  )
}

/** One line, which opens to all of the cookie. */
function CookieLine({
  name,
  children,
  extras,
  deleted,
  facts,
}: {
  name: string
  children?: ReactNode
  extras?: string
  deleted?: boolean
  facts: [string, string][]
}) {
  const [isOpen, setOpen] = useState(false)
  return (
    <li>
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={({ currentTarget }) => {
          // Safari's engine does not, and the arrows go on from here.
          currentTarget.focus()
          setOpen(!isOpen)
        }}
      >
        <strong>{name}</strong>
        <code>{children}</code>
        {deleted && <small className="deleted">Deleted</small>}
        {extras && <small>{extras}</small>}
      </button>
      {isOpen && (
        <dl>
          {facts.map(
            ([label, value]) =>
              value && (
                <Fragment key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </Fragment>
              ),
          )}
        </dl>
      )}
    </li>
  )
}

export function Cookies({
  response: { cookies = [], sentCookies = [], receivedAt },
  problem,
  onOpenJar,
}: {
  response: Response
  problem?: SendResult["cookieProblem"]
  onOpenJar: () => void
}) {
  return (
    <div className="scroll cookies" tabIndex={-1}>
      {problem && <JarProblem problem={problem} onOpenJar={onOpenJar} />}
      {cookies.length > 0 && (
        <section aria-label="Received">
          <h3>
            Received<small>{cookies.length}</small>
          </h3>
          <ul>
            {cookies.map((cookie, index) => {
              const { name, value } = cookie
              // Two cookies can have the same name.
              const key = `${index} ${name}`
              if (isDeleted(cookie, receivedAt))
                return (
                  <CookieLine
                    key={key}
                    name={name}
                    deleted
                    facts={cookieFacts({ ...cookie, value: "" })}
                  />
                )
              const before = valueBefore(cookie, cookies, sentCookies)
              const facts = cookieFacts(cookie)
              return (
                <CookieLine
                  key={key}
                  name={name}
                  extras={cookieExtras(cookie)}
                  facts={
                    before === undefined ? facts : [["Sent", before], ...facts]
                  }
                >
                  {before !== undefined && <i>{before || '""'} → </i>}
                  {value}
                </CookieLine>
              )
            })}
          </ul>
        </section>
      )}
      {sentCookies.length > 0 && (
        <section aria-label="Sent">
          <h3>
            Sent<small>{sentCookies.length}</small>
          </h3>
          <ul>
            {sentCookies.map(({ name, value }, index) => (
              <CookieLine
                key={`${index} ${name}`}
                name={name}
                facts={[["Value", value]]}
              >
                {value}
              </CookieLine>
            ))}
          </ul>
        </section>
      )}
      {!cookies.length && !sentCookies.length && (
        <p className="empty">No cookies were sent or received.</p>
      )}
    </div>
  )
}
