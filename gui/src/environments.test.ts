import { expect, it } from "bun:test"
import { inOrder } from "./Environments"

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
