import { expect, it } from "bun:test"
import { filterItems } from "./filterItems"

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
