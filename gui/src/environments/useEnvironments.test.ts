import { expect, it } from "bun:test"
import { inOrder, keepTyped } from "./useEnvironments"

it("keeps the rows where they were after a save", () => {
  const rows = (...names: string[]) =>
    names.map(
      (name) => ({ name, value: "", enabled: true, type: "text" }) as const,
    )
  const file = { name: "local", version: "1", rows: rows("a", "b", "new", "c") }
  const names = (before?: ReturnType<typeof rows>) =>
    inOrder(file, before).rows.map(({ name }) => name)
  expect(names()).toEqual(["a", "b", "new", "c"])
  expect(names(rows("c", " b ", "gone", "a"))).toEqual(["c", "b", "a", "new"])
})

it("keeps what was typed during a save, but not a secret that is stored now", () => {
  const row = (name: string, value: string, more = {}) => ({
    name,
    value,
    enabled: true,
    type: "secret" as const,
    ...more,
  })
  const old = { origin: "token" }
  const stored = (name: string) =>
    row(name, "", { origin: name, status: "keychain" })
  const sent = [row("token", "typed", old), row("new", "first")]
  const saved = [stored("token"), stored("new")]
  expect(keepTyped(sent, sent, saved)).toEqual(saved)
  const later = [
    row("token", "typed more", old),
    row("new", "second"),
    row("later", "x"),
  ]
  expect(keepTyped(later, sent, saved)).toEqual([
    { ...stored("token"), value: "typed more" },
    { ...stored("new"), value: "second" },
    row("later", "x"),
  ])
})
