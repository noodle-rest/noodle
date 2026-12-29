import { describe, expect, it } from "bun:test"
import type { Collection } from "../backend/noodle"
import {
  endText,
  filterOf,
  filterTags,
  goneItem,
  groupsOf,
  progressText,
  runItems,
  tagCounts,
  tagPlaces,
  takeStep,
  toggled,
  lastTagStart,
  toggleTag,
  type Run,
  type RunRow,
} from "./runner"

const request = (id: string, name = id) => ({
  type: "request" as const,
  ...{ id, name, method: "GET" as const },
})
const items = runItems({
  tree: [
    {
      type: "folder",
      path: "users",
      name: "People",
      children: [
        request("users/list", "List"),
        {
          type: "folder",
          path: "users/admin",
          name: "Admin",
          children: [request("users/admin/ban", "Ban")],
        },
        request("users/log-in", "Log in"),
      ],
    },
    request("users-export"),
    request("ping"),
  ],
  tags: {
    "users/": ["smoke"],
    "users/admin/": ["smoke"],
    "users/list": ["smoke", "slow"],
    "users/admin/ban": ["smoke", "slow down"],
    "users/log-in": ["smoke"],
  },
  hooks: { setup: "users/log-in", teardown: "users-export" },
} as unknown as Collection)
const ids = (list: { id: string }[]) => list.map(({ id }) => id)
const found = (filter: string) => ids(items.filter(filterOf(filter, items)))

describe("the requests", () => {
  it("are in the order of a run, under their folders", () => {
    expect(ids(items)).toEqual([
      "users/log-in",
      "users/list",
      "users/admin/ban",
      "ping",
      "users-export",
    ])
    expect(
      groupsOf(items, (item) => item).map(({ item, rows }) => [
        item.folders.join("/"),
        rows.length,
      ]),
    ).toEqual([
      ["People", 2],
      ["People/Admin", 1],
      ["", 2],
    ])
    expect(items[1]).toMatchObject({
      tags: ["smoke", "slow"],
      folderTags: ["smoke"],
    })
    expect(goneItem("users/old")).toMatchObject({
      name: "old",
      folders: ["users"],
    })
    expect(goneItem("old")).toMatchObject({ name: "old", folders: [] })
  })

  it("are found by name, folder, and tag", () => {
    expect(found("")).toHaveLength(5)
    expect(found("people ban")).toEqual(["users/admin/ban"])
    expect(found("SMOKE")).toHaveLength(3)
    // The whole tag, unless it is still being typed.
    expect(found("#slow")).toEqual(["users/list"])
    expect(found("#slow down")).toEqual(["users/admin/ban"])
    expect(found("#slo")).toEqual(["users/list", "users/admin/ban"])
    expect(found("#smoke #slow list")).toEqual(["users/list"])
    expect(found("#nothing")).toEqual([])
    // Only that folder, with those inside.
    expect(found("users/")).toEqual([
      "users/log-in",
      "users/list",
      "users/admin/ban",
    ])
  })

  it("have tags to choose from, which join the filter and leave it", () => {
    const counts = tagCounts(items)
    expect(counts).toEqual([
      ["slow", 1],
      ["slow down", 1],
      ["smoke", 3],
    ])
    const known = counts.map(([tag]) => tag)
    expect(filterTags("list #slow down", known)).toEqual(["slow down"])
    expect(tagPlaces(" slow #slow down  #slow #smo", known)).toEqual([
      { start: 6, end: 16 },
      { start: 18, end: 23 },
    ])
    expect(filterTags("#slow down\tlist", known)).toEqual(["slow down"])
    expect(lastTagStart("list #build#")).toBe(5)
    expect(lastTagStart("ping\t#smo")).toBe(5)
    expect(lastTagStart("build#1")).toBe(-1)
    expect(toggleTag("list", "slow down", known)).toBe("list #slow down")
    expect(toggleTag("#slow down list #smoke", "slow down", known)).toBe(
      "list #smoke",
    )
  })

  it("are checked together, and keep what the filter hides", () => {
    const some = toggled(items, { chosen: null }, ["ping"])
    expect(some).not.toContain("ping")
    expect(some).toHaveLength(4)
    // Partly checked, they become checked.
    expect(toggled(items, { chosen: some }, ["ping", "users/list"])).toEqual([
      ...some,
      "ping",
    ])
  })
})

describe("the rows of a run", () => {
  const started = takeStep([], {
    type: "start",
    requests: [{ id: "a", stage: "setup" }, { id: "b" }],
    iterations: 2,
  })

  it("changes only the row of a step", () => {
    expect(started).toHaveLength(4)
    const place = { id: "b", iteration: 1 }
    const sending = takeStep(started, { type: "sending", ...place })
    expect(sending.map(({ state }) => state)).toEqual([
      "waiting",
      "waiting",
      "waiting",
      "sending",
    ])
    expect(sending[0]).toBe(started[0]!)
    const done = takeStep(sending, {
      type: "done",
      ...place,
      outcome: "failed",
      status: 500,
      timeMs: 12,
    })
    expect(done[3]).toMatchObject({ state: "failed", status: 500, timeMs: 12 })
    expect(progressText({ id: 1, rows: done, running: true })).toBe("1 of 4")
  })

  it("says how the run ended", () => {
    const end = (states: RunRow["state"][], cancelled = false) => {
      const rows = states.map((state, at) => ({ key: `${at}`, id: "a", state }))
      const result = { summary: { durationMs: 1060 }, cancelled }
      return endText({ id: 1, rows, running: false, result } as unknown as Run)
    }
    expect(end(["passed", "failed"])).toBe("1.06 s")
    expect(end(["failed", "skipped"])).toBe("1 skipped, 1.06 s")
    expect(end(["passed", "skipped"], true)).toBe("Stopped after 1.06 s")
  })
})
