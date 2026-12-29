import { expect, it } from "bun:test"
import {
  cookieDetails,
  cookieExtras,
  cookieFacts,
  cookieGroups,
  cookieProblem,
  expiryFrom,
  expiryText,
  isDeleted,
  storageReason,
  valueBefore,
  type JarCookie,
} from "./cookies"

const NOW = new Date(2026, 11, 29, 12).getTime()
const cookie = (change: Partial<JarCookie> = {}): JarCookie => ({
  name: "id",
  value: "1",
  domain: "b.test",
  path: "/",
  expires: null,
  secure: false,
  httpOnly: false,
  hostOnly: true,
  ...change,
})
const at = (...date: [number, number, number, number, number]) =>
  new Date(...date).toISOString()

it("groups the cookies by domain and filters them by what they hold", () => {
  const cookies = [
    cookie(),
    cookie({ name: "theme", value: "Dark" }),
    cookie({ name: "cart", domain: "a.test", path: "/shop" }),
  ]
  const found = (filter?: string) =>
    cookieGroups(cookies, filter).map(([domain, list]) => [
      domain,
      ...list.map(({ name }) => name),
    ])
  expect(found()).toEqual([
    ["a.test", "cart"],
    ["b.test", "id", "theme"],
  ])
  expect(found(" dark ")).toEqual([["b.test", "theme"]])
  expect(found("/shop")).toEqual([["a.test", "cart"]])
  expect(found("b.test")).toEqual([])
})

it("describes a cookie in one line", () => {
  expect(cookieDetails(cookie(), NOW)).toBe("Path / · session")
  const expires = at(2027, 0, 5, 9, 30)
  expect(
    cookieDetails(
      cookie({ expires, secure: true, httpOnly: true, sameSite: "lax" }),
      NOW,
    ),
  ).toBe("Path / · expires Jan 5, 09:30 · Secure · HttpOnly · SameSite Lax")
  expect(cookieDetails(cookie({ expires: at(2028, 0, 5, 9, 30) }), NOW)).toBe(
    "Path / · expires Jan 5, 2028",
  )
  // The jar keeps it until the next request to that domain.
  expect(cookieDetails(cookie({ expires: at(2026, 11, 28, 0, 5) }), NOW)).toBe(
    "Path / · expired Dec 28, 00:05",
  )
})

it("shows only what is special about a received cookie", () => {
  expect(cookieExtras(cookie(), NOW)).toBe("")
  const expires = at(2027, 0, 28, 14, 25)
  const special = cookie({
    path: "/cart",
    expires,
    httpOnly: true,
    secure: true,
  })
  expect(cookieExtras(special, NOW)).toBe("/cart · HttpOnly · Secure · Jan 28")
  expect(cookieFacts({ ...special, sameSite: "lax" })).toEqual([
    ["Value", "1"],
    ["Domain", "b.test"],
    ["Path", "/cart"],
    ["Expires", "2027-01-28 14:25"],
    ["SameSite", "Lax"],
    ["Flags", "HttpOnly, Secure"],
  ])
})

it("knows the value that a response changed", () => {
  const sent = [{ name: "id", value: "0" }]
  const id = cookie()
  expect(valueBefore(id, [id], sent)).toBe("0")
  expect(valueBefore(id, [id], [{ name: "id", value: "1" }])).toBeUndefined()
  expect(valueBefore(id, [id], [])).toBeUndefined()
  // Two paths: it could be either of them.
  expect(valueBefore(id, [id], [...sent, ...sent])).toBeUndefined()
  expect(valueBefore(id, [id, id], sent)).toBeUndefined()
})

it("knows a cookie that the response deletes", () => {
  expect(isDeleted(cookie(), NOW)).toBe(false)
  expect(isDeleted(cookie({ expires: at(1970, 0, 2, 0, 0) }), NOW)).toBe(true)
  expect(isDeleted(cookie({ expires: at(2027, 0, 5, 9, 30) }), NOW)).toBe(false)
})

it("reads the expiry as it writes it", () => {
  const expires = new Date(2026, 11, 30, 14, 25, 37).toISOString()
  expect(expiryText(expires)).toBe("2026-12-30 14:25")
  // Unchanged, it keeps its seconds.
  expect(expiryFrom("2026-12-30 14:25", expires)).toBe(expires)
  expect(expiryFrom("2026-12-30 14:25")).toBe(at(2026, 11, 30, 14, 25))
  expect(expiryFrom(" 2026-12-30 ")).toBe(at(2026, 11, 30, 0, 0))
  expect(expiryText(null)).toBe("")
  expect(expiryFrom("", expires)).toBeNull()
  for (const text of [
    "tomorrow",
    "2026-02-31",
    "2026-13-01",
    "2026-12-30 24:10",
    "2026-12-30 10:70",
    "0099-12-30",
  ])
    expect(() => expiryFrom(text)).toThrow("The date is not valid")
})

it("explains what noodle refused", () => {
  const problem = (message: string) => cookieProblem(message, "Not saved")
  expect(problem("cookie domain must be a hostname")).toBe(
    "The domain must be a hostname\nFor example, api.shop.test",
  )
  expect(problem("cookie domain or attributes are invalid: No")).toBe(
    "The cookie is not valid\nNo",
  )
  const storage =
    "Cookie storage is unavailable because its encryption key could not be loaded."
  expect(problem(storage)).toBe(
    "Not saved\nIts encryption key could not be loaded.",
  )
  expect(storageReason("Cookie storage could not be read.")).toBe(
    "Cookie storage could not be read.",
  )
  expect(problem("The cookie jar is off")).toBe("The cookie jar is off")
})
