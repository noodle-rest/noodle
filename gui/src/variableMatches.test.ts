import { expect, it } from "bun:test"
import { variableMatches } from "./variableMatches"

const variables = ["user_id", "base_url", "API_URL"]
const names = (text: string, cursor = text.length) =>
  variableMatches(text, cursor, variables)?.names

it("suggests the variables that contain the typed name", () => {
  expect(names("$")).toEqual(["API_URL", "base_url", "user_id"])
  expect(names("$URL")).toEqual(["API_URL", "base_url"])
  expect(names("$nothing")).toBeUndefined()
  expect(names("base")).toBeUndefined()
  expect(names("$$base")).toBeUndefined()
  // A finished name needs no list, but one with the cursor inside does.
  expect(names("$base_url")).toBeUndefined()
  expect(variableMatches("$base_url/a", 3, variables)).toEqual({
    start: 0,
    end: 9,
    prefix: "ba",
    names: ["base_url"],
  })
})
