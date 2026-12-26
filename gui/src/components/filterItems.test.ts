import { expect, it } from "bun:test"
import { filterItems, matchParts } from "./filterItems"

it("matches every word and puts label matches first", () => {
  const items = [
    { label: "Create user", detail: "$base_url/team", method: "POST" },
    { label: "Team members", detail: "$base_url/members" },
    { label: "Log out", keywords: "auth/logout" },
  ]
  const labels = (query: string) =>
    filterItems(items, query).map(({ label }) => label)
  expect(labels("team")).toEqual(["Team members", "Create user"])
  expect(labels("post USER")).toEqual(["Create user"])
  expect(labels("auth/")).toEqual(["Log out"])
  expect(labels("nothing")).toEqual([])
  expect(labels("  ")).toHaveLength(3)
})

it("tells which part of a text matches", () => {
  expect(matchParts("Edit request", "REQ")).toEqual(["Edit ", "req", "uest"])
  expect(matchParts("/users/:id", "id use")).toEqual([
    "/",
    "use",
    "rs/:",
    "id",
    "",
  ])
  expect(matchParts("a.b", ".")).toEqual(["a", ".", "b"])
  expect(matchParts("users", "u user")).toEqual(["", "user", "s"])
  expect(matchParts("Ping", " ")).toEqual(["Ping"])
})
