import { expect, it } from "bun:test"
import { variableMarks, variableMatches } from "./variableMatches"

const variables = ["user_id", "base_url", "API_URL"]
const names = (text: string, body?: "json" | "text") =>
  variableMatches(text, text.length, variables, body)?.names

it("suggests the variables that contain the typed name", () => {
  expect(names("$")).toEqual(["API_URL", "base_url", "user_id"])
  expect(names("$URL")).toEqual(["API_URL", "base_url"])
  expect(names("$nothing")).toBeUndefined()
  expect(names("base")).toBeUndefined()
  expect(names("$$base")).toBeUndefined()
  // A finished name needs no list, but one with the cursor inside does.
  expect(names("$base_url")).toBeUndefined()
  const asked = variableMatches("$base_url", 9, variables, undefined, true)
  expect(asked?.names).toEqual(["base_url"])
  expect(variableMatches("$base_url/a", 3, variables)).toEqual({
    token: { start: 0, end: 9, prefix: "ba" },
    names: ["base_url"],
  })
})

it("suggests generated values only in bodies", () => {
  expect(names("$ran", "json")).toEqual(["random."])
  expect(names("$ran")).toBeUndefined()
  expect(names('{"a": $random.uu', "json")).toEqual(["random.uuid"])
  expect(names("$random.", "text")!.length).toBeGreaterThan(50)
  expect(names("$random.uuid", "text")).toBeUndefined()
})

it("tells generated values from variables", () => {
  const generated = (body?: "json") =>
    variableMarks("$user_id $time.iso", variables, body).map(
      (mark) => mark.generated,
    )
  expect(generated("json")).toEqual([false, true])
  expect(generated()).not.toContain(true)
})

it("marks unknown variables and invalid generated values", () => {
  const missing = (text: string, known?: string[]) =>
    variableMarks(text, known, "json").map((mark) => mark.missing)
  const text = '{"a": $random.uuid, "b": $random.nope, "c": $x, "d": $user_id}'
  expect(missing(text, variables)).toEqual([false, true, true, false])
  expect(missing(text)).toEqual([false, true, false, false])
  expect(missing("$random.number({})$random.number(1)")).toEqual([false, true])
})
