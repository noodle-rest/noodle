import { expect, it } from "bun:test"
import { addTags } from "./tags"

it("adds typed or pasted tags once, without empty ones", () => {
  expect(addTags(["smoke"], " orders, smoke,, slow ")).toEqual([
    "smoke",
    "orders",
    "slow",
  ])
  expect(addTags(["smoke"], "  ")).toEqual(["smoke"])
})
