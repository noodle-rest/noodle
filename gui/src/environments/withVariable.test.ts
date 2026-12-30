import { expect, it } from "bun:test"
import { withVariable } from "./useEnvironments"

const row = (name: string, value = "", enabled = true) => ({
  name,
  value,
  enabled,
  type: "text" as const,
})

it("adds a variable at the end, or turns on and changes the one that is there", () => {
  const rows = [row("team", "old", false), row("host", "x")]
  expect(withVariable(rows, "id")).toEqual([...rows, row("id")])
  expect(withVariable(rows, "team")).toEqual([row("team", "old"), rows[1]!])
  const change = { value: "core", type: "secret" as const }
  expect(withVariable(rows, "team", change)[0]).toMatchObject(change)
  // One that is off must not end up in the file as a text.
  const off = [{ ...row("pin", "", false), type: "secret" as const }]
  expect(withVariable(off, "pin", { value: "1", type: "text" })).toEqual([
    { name: "pin", value: "1", enabled: true, type: "secret" },
  ])
})
