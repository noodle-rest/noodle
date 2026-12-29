import type { ResponseCookie } from "../../../src/schema"
import type { CookieJar } from "../backend/noodle"

export type JarCookie = CookieJar["cookies"][number]

export const cookieKey = ({
  domain,
  path,
  name,
}: Pick<JarCookie, "domain" | "path" | "name">) =>
  JSON.stringify([domain, path, name])

/** The cookies of each domain that have the text in their name, value, or path. */
export function cookieGroups(cookies: JarCookie[], filter = "") {
  const text = filter.trim().toLowerCase()
  const groups = new Map<string, JarCookie[]>()
  for (const cookie of cookies) {
    const { name, value, path, domain } = cookie
    if (![name, value, path].some((it) => it.toLowerCase().includes(text)))
      continue
    groups.set(domain, [...(groups.get(domain) ?? []), cookie])
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b))
}

const isPast = (expires: string | null | undefined, now: number) =>
  !!expires && Date.parse(expires) <= now

/** Whether a response deletes the cookie: when it came, the cookie was already over. */
export const isDeleted = (
  { expires }: ResponseCookie,
  receivedAt = Date.now(),
) => isPast(expires, receivedAt)

const two = (value: number) => String(value).padStart(2, "0")
const timeOf = (date: Date) =>
  `${two(date.getHours())}:${two(date.getMinutes())}`

const TEN_MONTHS = 300 * 24 * 60 * 60 * 1000

/** The time for what is near, unless it is left out, and the year for the rest. */
function shortDate(date: Date, now: number, withTime = true) {
  const day = date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  })
  const isNear = Math.abs(date.getTime() - now) < TEN_MONTHS
  if (!isNear) return `${day}, ${date.getFullYear()}`
  return withTime ? `${day}, ${timeOf(date)}` : day
}

const capital = (text: string) => text[0]!.toUpperCase() + text.slice(1)

/** Everything of a saved cookie but its name, value, and domain, in one line. */
export function cookieDetails(cookie: JarCookie, now = Date.now()) {
  const { path, expires, secure, httpOnly, sameSite } = cookie
  return [
    `Path ${path}`,
    expires
      ? `${isPast(expires, now) ? "expired" : "expires"} ${shortDate(new Date(expires), now)}`
      : "session",
    secure && "Secure",
    httpOnly && "HttpOnly",
    sameSite && `SameSite ${capital(sameSite)}`,
  ]
    .filter(Boolean)
    .join(" · ")
}

/** What a received cookie has that most do not, for the end of its line. */
export function cookieExtras(cookie: ResponseCookie, now = Date.now()) {
  const { path, expires, secure, httpOnly } = cookie
  return [
    path !== "/" && path,
    httpOnly && "HttpOnly",
    secure && "Secure",
    expires && shortDate(new Date(expires), now, false),
  ]
    .filter(Boolean)
    .join(" · ")
}

/** All that a received cookie says, by name. */
export const cookieFacts = (cookie: ResponseCookie): [string, string][] => {
  const { value, domain, path, expires, secure, httpOnly, sameSite } = cookie
  return [
    ["Value", value],
    ["Domain", domain ?? ""],
    ["Path", path ?? ""],
    ["Expires", expires ? expiryText(expires) : "When the session ends"],
    ["SameSite", sameSite ? capital(sameSite) : ""],
    [
      "Flags",
      [httpOnly && "HttpOnly", secure && "Secure"].filter(Boolean).join(", "),
    ],
  ]
}

/**
 * The value that the request sent, when the response changed it. Cookies of
 * different paths can share a name, and then it is not known which one changed.
 */
export function valueBefore(
  cookie: ResponseCookie,
  cookies: ResponseCookie[],
  sent: { name: string; value: string }[],
) {
  const isSame = ({ name }: { name: string }) => name === cookie.name
  const [before, ...others] = sent.filter(isSame)
  return before &&
    !others.length &&
    cookies.filter(isSame).length === 1 &&
    before.value !== cookie.value
    ? before.value
    : undefined
}

/** `2026-12-30 14:25`, in the time of this computer. */
export function expiryText(expires: string | null) {
  if (!expires) return ""
  const date = new Date(expires)
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())} ${timeOf(date)}`
}

/** Reads that text again. Without a change, the date keeps its seconds. */
export function expiryFrom(text: string, before: string | null = null) {
  const typed = text.trim()
  if (typed === expiryText(before)) return before
  if (!typed) return null
  const [, year, month, day, hour = 0, minute = 0] =
    /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/.exec(typed) ?? []
  const date = new Date(+year!, +month! - 1, +day!, +hour, +minute)
  // The 31st of February would become a day in March, and the year 99 is 1999.
  if (
    date.getFullYear() !== +year! ||
    date.getMonth() !== +month! - 1 ||
    date.getDate() !== +day! ||
    +hour > 23 ||
    +minute > 59
  )
    throw new Error("The date is not valid\nFor example, 2026-12-30 14:25")
  return date.toISOString()
}

const PROBLEMS: Record<string, string> = {
  "cookie name is required": "Enter a name",
  "cookie domain is required": "Enter a domain",
  "cookie domain must be a hostname":
    "The domain must be a hostname\nFor example, api.shop.test",
  "cookie path must start with /": "The path must start with /",
  "cookie contains an invalid name or value":
    "The name or the value has a character that is not allowed\nSpaces, quotes, commas, semicolons, and backslashes are not",
}

/** Why the jar cannot be used, as a sentence. */
export function storageReason(message: string) {
  const reason = message.replace("Cookie storage is unavailable because ", "")
  return reason.charAt(0).toUpperCase() + reason.slice(1)
}

/** What to say, with the reason in the next line, when noodle refuses a change. */
export function cookieProblem(message: string, failed: string) {
  const [, invalid] =
    /^cookie domain or attributes are invalid(?:: )?(.*)/.exec(message) ?? []
  if (invalid !== undefined) return `The cookie is not valid\n${invalid}`
  return message.startsWith("Cookie storage")
    ? `${failed}\n${storageReason(message)}`
    : (PROBLEMS[message] ?? message)
}
