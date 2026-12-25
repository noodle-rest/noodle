import { expect, it } from "bun:test"
import type { TreeItem } from "./noodle"
import { filterTree, findRequest } from "./tree"

const get: TreeItem = {
  type: "request",
  id: "users/admin/get",
  name: "Get admin",
  method: "GET",
  url: "$base_url/admins/1",
}
const tree: TreeItem[] = [
  {
    type: "folder",
    path: "users",
    name: "Users",
    children: [
      { type: "folder", path: "users/admin", name: "Admin", children: [get] },
      { type: "folder", path: "users/empty", name: "Empty", children: [] },
    ],
  },
  { type: "request", id: "ping", name: "Ping", method: "GET", url: "/ping" },
]

it("filters nested requests by name, ID, or URL and drops empty folders", () => {
  for (const query of ["GET ADMIN", "admin/get", "/admins/1"]) {
    const [users, ...rest] = filterTree(tree, query)
    expect(rest).toEqual([])
    expect(users).toMatchObject({
      path: "users",
      children: [{ children: [get] }],
    })
  }
  expect(filterTree(tree, "nothing")).toEqual([])
  expect(filterTree(tree, "  ")).toBe(tree)
})

it("finds nested requests by ID", () => {
  expect(findRequest(tree, "users/admin/get")).toBe(get)
  expect(findRequest(tree, "users/admin")).toBeUndefined()
  expect(findRequest(tree, null)).toBeUndefined()
})
