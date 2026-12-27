import { expect, it } from "bun:test"
import { ACTIONS } from "../keyboard/keys"
import { TIPS, tipsFor } from "./tips"

it("shows the keys of the actions", () => {
  const names: string[] = []
  const tips = tipsFor((name) => {
    names.push(name)
    return "K"
  })
  expect(tips).toHaveLength(TIPS.length)
  expect(names.filter((name) => !(name in ACTIONS))).toEqual([])
  expect(tips[1]).toEqual(["Find any request with ", "K", ""])
})

it("leaves out the tips whose action has no key", () => {
  const tips = tipsFor((name) => (name === "request_find" ? undefined : "K"))
  expect(tips).toHaveLength(TIPS.length - 1)
  expect(tipsFor(() => undefined).length).toBeGreaterThan(0)
})
