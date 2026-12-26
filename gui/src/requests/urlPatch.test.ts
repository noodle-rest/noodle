import { expect, it } from "bun:test"
import type { Request } from "../../../src/schema"
import { urlPatch } from "./UrlField"

const request = { url: "", params: [] } as unknown as Request

it("moves the query and path tokens of a typed URL to the parameters", () => {
  expect(urlPatch(request, "$base/users/:id?page=2")).toMatchObject({
    url: "$base/users/:id",
    params: [{ name: "page", value: "2", enabled: true }],
    pathParams: [{ name: "id", value: "" }],
  })
  // Requests without path parameters get no empty list, which would be a change.
  expect(urlPatch(request, "$base/users")).toEqual({
    url: "$base/users",
    params: [],
  })
})
