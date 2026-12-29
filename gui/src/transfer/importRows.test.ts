import { describe, expect, it } from "bun:test"
import type { TreeItem } from "../backend/noodle"
import { importRows } from "./importRows"

const request = (name: string, method: "GET" | "POST", url: string) =>
  ({ type: "request", id: name, name, method, url }) as TreeItem
const warning = (path: string[], message: string, skipped = false) => ({
  path,
  message,
  skipped,
})

const tree: TreeItem[] = [
  {
    type: "folder",
    path: "pets",
    name: "Pets",
    children: [
      request("List", "GET", "$base_url/pets"),
      request("Show", "GET", "$base_url/pets/:id"),
    ],
  } as TreeItem,
  request("Login", "POST", "$base_url/login"),
]

describe("importRows", () => {
  it("puts a warning at its request, and a skipped one in its folder", () => {
    const { rows, rest } = importRows(tree, [
      warning(["Shop", "Pets", "List"], "No scripts"),
      warning(["Shop", "Pets", "Purge"], "Skipped", true),
      warning(["Shop", "Pets"], "No Digest"),
      warning(["Shop"], "No proxy"),
      warning(["Shop", "Old", "Gone"], "Lost"),
    ])
    expect(rest).toEqual(["No proxy", "Old / Gone: Lost"])
    expect(rows[0]).toMatchObject({
      name: "Pets",
      notes: ["No Digest"],
      children: [
        { name: "List", method: "GET", notes: ["No scripts"] },
        { name: "Show", notes: [] },
        { name: "Purge", skipped: true, notes: ["Skipped"] },
      ],
    })
  })

  it("finds the operation of an OpenAPI warning", () => {
    const { rows, rest } = importRows(tree, [
      warning(["GET /pets/{id}"], "No callbacks"),
      warning(["TRACE /pets"], "No TRACE", true),
      warning(["GET /other"], "Lost"),
    ])
    expect(rows[0]!.children![1]!.notes).toEqual(["No callbacks"])
    expect(rows.at(-1)).toEqual({
      name: "TRACE /pets",
      notes: ["No TRACE"],
      skipped: true,
    })
    expect(rest).toEqual(["GET /other: Lost"])
  })

  it("finds an operation behind a server with variables and a path", () => {
    const { rows } = importRows(
      [
        request("Admin", "GET", "https://$tenant.shop.test/v1/admin/pets"),
        request("List", "GET", "https://$tenant.shop.test/v1/pets"),
        request("Pet", "GET", "https://$tenant.shop.test/v1/pets/{pet.id}"),
      ],
      [
        warning(["GET /pets"], "No callbacks"),
        warning(["GET /pets/{pet.id}"], "No links"),
      ],
    )
    expect(rows.map(({ notes }) => notes)).toEqual([
      [],
      ["No callbacks"],
      ["No links"],
    ])
  })
})
