import { expect, it } from "bun:test"
import type { TreeItem } from "../backend/noodle"
import { allRequests, ancestors, folderPaths } from "./tree"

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

it("lists requests, folders, and ancestors", () => {
  expect(allRequests(tree).map(({ id }) => id)).toEqual([
    "users/admin/get",
    "ping",
  ])
  expect(folderPaths(tree)).toEqual(["users", "users/admin", "users/empty"])
  expect(ancestors("users/admin/get")).toEqual(["users", "users/admin"])
  expect(ancestors("ping")).toEqual([])
})
