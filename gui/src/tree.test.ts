import { expect, it } from "bun:test"
import type { TreeItem } from "./noodle"
import { allRequests, ancestors, filterTree, folderPaths } from "./tree"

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

it("lists requests, folders, and ancestors", () => {
  expect(allRequests(tree).map(({ id }) => id)).toEqual([
    "users/admin/get",
    "ping",
  ])
  expect(folderPaths(tree)).toEqual(["users", "users/admin", "users/empty"])
  expect(ancestors("users/admin/get")).toEqual(["users", "users/admin"])
  expect(ancestors("ping")).toEqual([])
})
