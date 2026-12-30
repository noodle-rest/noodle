import { expect, it } from "bun:test"
import type { TreeItem } from "../backend/noodle"
import {
  allRequests,
  ancestors,
  arrowTarget,
  dropMark,
  dropTarget,
  folderPaths,
  inheritedAuth,
  movedPlace,
  scriptsBefore,
} from "./tree"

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

const request = (id: string): TreeItem => ({
  type: "request",
  id,
  name: id,
  method: "GET",
  url: "/",
})
const folder = (path: string, ...children: TreeItem[]): TreeItem => ({
  type: "folder",
  path,
  name: path,
  children,
})
const places = [
  folder("a", folder("a/b", request("a/b/x")), request("a/x"), request("a/y")),
  folder("c"),
  request("one"),
  request("two"),
]

it("drops between the rows, or into a folder", () => {
  const over = (from: string, place: string, at: number, expanded = false) =>
    dropTarget(places, from, { place, at, expanded })
  expect(over("two", "one", 0.2)).toEqual({ parent: "", before: "one" })
  expect(over("two", "a/x", 0.8)).toEqual({ parent: "a", before: "a/y" })
  expect(over("two", "a/y", 0.8)).toEqual({ parent: "a", before: null })
  expect(over("two", "a/", 0.1)).toEqual({ parent: "a" })
  expect(over("c/", "a/", 0.1)).toEqual({ parent: "", before: "a/" })
  expect(over("c/", "a/", 0.5)).toEqual({ parent: "a" })
  expect(over("c/", "a/b/", 0.9)).toEqual({ parent: "a", before: null })
  expect(over("c/", "a/b/", 0.9, true)).toEqual({ parent: "a/b" })
  // A folder stays above the requests.
  expect(over("a/", "one", 0.9)).toEqual({ parent: "", before: null })
  expect(dropTarget(places, "a/x")).toEqual({ parent: "", before: null })

  // Where it already is, and into itself.
  expect(over("one", "one", 0.9)).toBeNull()
  expect(over("one", "two", 0.1)).toBeNull()
  expect(over("a/x", "a/", 0.5)).toBeNull()
  expect(over("a/", "c/", 0.1)).toBeNull()
  expect(over("a/", "a/b/", 0.5)).toBeNull()
  expect(over("a/", "a/x", 0.5)).toBeNull()
  expect(dropTarget(places, "two")).toBeNull()
})

it("marks where a drop lands", () => {
  const mark = (from: string, parent: string, before?: string | null) => {
    const { place, side } = dropMark(places, from, { parent, before })
    return `${side} ${place}`
  }
  expect(mark("two", "a")).toBe("in a/")
  expect(mark("two", "", "one")).toBe("above one")
  expect(mark("one", "", null)).toBe("below two")
  expect(mark("a/", "", null)).toBe("below c/")
  expect(mark("c/", "a/b", null)).toBe("above a/b/x")
  expect(mark("one", "", null)).toBe("below two")
  expect(dropMark([folder("a")], "a/x", { parent: "", before: null })).toEqual({
    place: "a/",
    side: "below",
  })
})

it("moves with the arrows", () => {
  const move = (from: string, arrow: string) => arrowTarget(places, from, arrow)
  expect(move("two", "up")).toEqual({ parent: "", before: "one" })
  expect(move("one", "up")).toBeNull()
  expect(move("one", "down")).toEqual({ parent: "", before: null })
  expect(move("two", "down")).toBeNull()
  expect(move("a/x", "right")).toEqual({ parent: "a/b" })
  expect(move("one", "right")).toEqual({ parent: "c" })
  expect(move("c/", "right")).toEqual({ parent: "a" })
  expect(move("a/", "right")).toBeNull()
  expect(move("a/x", "left")).toEqual({ parent: "" })
  expect(move("a/b/", "left")).toEqual({ parent: "", before: "c/" })
  expect(move("one", "left")).toBeNull()
})

it("follows what moved", () => {
  expect(movedPlace("a/b/x", "a/b/", "c/b/")).toBe("c/b/x")
  expect(movedPlace("a/b/", "a/b/", "b/")).toBe("b/")
  expect(movedPlace("a/bc", "a/b/", "b/")).toBe("a/bc")
  expect(movedPlace("a/x", "a/x", "x")).toBe("x")
  expect(movedPlace("a/xy", "a/x", "x")).toBe("a/xy")
})

it("finds the nearest auth around a request or folder", () => {
  const auths = { "": "collection", users: "outer", "users/admin": "own" }
  const wrap = Object.fromEntries(
    Object.entries(auths).map(([path, name]) => [path, { name }]),
  )
  const at = (id: string) => inheritedAuth(wrap, id)
  expect(at("users/admin/get")).toEqual({ path: "users/admin", name: "own" })
  // A folder does not inherit from itself.
  expect(at("users/admin")).toEqual({ path: "users", name: "outer" })
  expect(at("other/get")).toEqual({ path: "", name: "collection" })
  expect(at("ping")).toEqual({ path: "", name: "collection" })
  expect(inheritedAuth({}, "users/admin/get")).toBeUndefined()
  expect(inheritedAuth({}, "constructor/get")).toBeUndefined()
})

it("lists whose scripts run before that of a request, from the outside", () => {
  const scripts = {
    "users/admin": { name: "Admin", phases: ["pre" as const] },
    users: { name: "Users", phases: ["post" as const] },
    "": { name: "Shop", phases: ["pre" as const, "post" as const] },
  }
  expect(scriptsBefore(scripts, "users/admin/get", "pre")).toEqual([
    { path: "", name: "Shop" },
    { path: "users/admin", name: "Admin" },
  ])
  expect(scriptsBefore(scripts, "ping", "tests")).toEqual([])
  expect(scriptsBefore({}, "constructor/get", "pre")).toEqual([])
})
