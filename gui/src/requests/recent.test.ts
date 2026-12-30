import { describe, expect, it } from "bun:test"
import { recentFirst } from "./recent"

const all = ["a", "b", "c", "d"].map((id) => ({ id }))
const show = (recent: string[], open: string | null) =>
  recentFirst(all, recent, open).map(
    ({ request, group, first }) =>
      `${group ? `${group}: ` : ""}${request.id}${first ? " *" : ""}`,
  )

describe("recentFirst", () => {
  it("puts the last used ones first, and the open one at their end", () =>
    expect(show(["c", "d", "a"], "c")).toEqual([
      "Recent: d *",
      "a",
      "c",
      "All requests: b",
    ]))
  it("goes back from a folder to the last request, and skips what is gone", () =>
    expect(show(["gone", "b"], null)).toEqual([
      "Recent: b *",
      "All requests: a",
      "c",
      "d",
    ]))
  it("has no groups before a second request was open", () =>
    expect(show(["a"], "a")).toEqual(["a", "b", "c", "d"]))
})
