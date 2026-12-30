import { expect, it } from "bun:test"
import { ownerOf, rowsIn } from "./files"

const FILES = ["settings.yml", "ping.yml", "users/folder.yml", "users/a.yml"]

it("knows what a file belongs to", () => {
  expect(FILES.map(ownerOf)).toEqual([
    { kind: "settings", id: "" },
    { kind: "request", id: "ping" },
    { kind: "folder", id: "users" },
    { kind: "request", id: "users/a" },
  ])
})

it("shows each file in its folder, except that of the folder itself", () => {
  expect(rowsIn(FILES, "")).toEqual(["settings.yml", "ping.yml"])
  expect(rowsIn(FILES, "users")).toEqual(["users/a.yml"])
})
