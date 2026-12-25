import { expect, it } from "bun:test"
import { urlParts } from "./urlParts"

it("marks variables, path parameters, and the query", () => {
  const url = "$base_url/teams/:team-id/users?notify=$flag&x=:no"
  expect(urlParts(url)).toEqual([
    { text: "$base_url", kind: "variable" },
    { text: "/teams/", kind: "text" },
    { text: ":team-id", kind: "path" },
    { text: "/users", kind: "text" },
    { text: "?notify=", kind: "query" },
    { text: "$flag", kind: "variable" },
    { text: "&x=:no", kind: "query" },
  ])
  // A port is not a path parameter.
  expect(urlParts("http://localhost:4400/a")).toEqual([
    { text: "http://localhost:4400/a", kind: "text" },
  ])
  expect(urlParts("")).toEqual([])
})
