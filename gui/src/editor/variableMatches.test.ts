import { expect, it } from "bun:test"
import { EXAMPLES } from "./examples"
import { callAt, variableMarks, variableMatches } from "./variableMatches"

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

it("puts first what starts with the typed name", () => {
  // Variables, unless only a generator starts with it.
  expect(names("$user", "json")!.slice(0, 2)).toEqual([
    "user_id",
    "random.userAgent",
  ])
  const emails = variableMatches("$email", 6, ["admin_email"], "json")
  expect(emails?.names).toEqual([
    "random.email",
    "random.exampleEmail",
    "admin_email",
  ])
  expect(names("$random.na", "json")![0]).toBe("random.name")
  // One letter is too little for generators.
  expect(names("$u", "json")).toEqual(["user_id", "API_URL", "base_url"])
})

it("finds the call and the argument with the cursor", () => {
  const at = (marked: string, body: "json" | "text" = "json") => {
    const cursor = marked.indexOf("|")
    const found = callAt(marked.replace("|", ""), cursor, body)
    return found && [found.name, found.active]
  }
  expect(at("$random.number(|)")).toEqual(["random.number", 0])
  expect(at('{"a": $time.format("a,b", |)}')).toEqual(["time.format", 1])
  expect(at('$random.pick(["a","b"|])')).toEqual(["random.pick", 0])
  expect(at('{"a": "$time.format(\\"a,b\\", |)"}')).toEqual(["time.format", 1])
  expect(at(String.raw`{"a": "$time.format(0, \"[a\\\",b|]\")"}`)).toEqual([
    "time.format",
    1,
  ])
  expect(at('$time.add("2026-01-01", 1, |', "text")).toEqual(["time.add", 2])
  expect(at('{"a": "$random.price(", "b": $random.float(|)}')).toEqual([
    "random.float",
    0,
  ])
  // Before, after, and below a call that is not finished.
  expect(at("$random.number|()")).toBeNull()
  expect(at("$random.number()|")).toBeNull()
  expect(at("$random.number(\n|", "text")).toBeNull()
})

it("has a sample for every generator", () => {
  for (const name of variableMatches("$random.", 8, [], "json")!.names)
    expect(EXAMPLES[name], name).toBeString()
})

it("suggests generated values only in bodies", () => {
  expect(names("$rand", "json")).toEqual(["random."])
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
