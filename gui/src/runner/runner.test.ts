import { describe, expect, it } from "bun:test"
import type { Collection } from "../backend/noodle"
import {
  chosenIds,
  eligibleIds,
  NO_OPTIONS,
  noMatchText,
  outcome,
  progressText,
  selectionText,
  tagsText,
  takeStep,
  toggled,
  type Run,
  type RunRow,
} from "./runner"

const request = (id: string) => ({
  type: "request" as const,
  id,
  name: id,
  method: "GET" as const,
})
const collection = {
  tree: [
    {
      type: "folder",
      path: "users",
      name: "Users",
      children: [request("users/log-in"), request("users/list")],
    },
    request("ping"),
    request("health"),
  ],
  tags: { "users/list": ["smoke", "slow"], ping: ["smoke"] },
  hooks: { setup: "users/log-in" },
} as unknown as Collection

const chosen = (options: Partial<typeof NO_OPTIONS>) => {
  const all = { ...NO_OPTIONS, ...options }
  return chosenIds(eligibleIds(collection, all), all)
}

describe("the selection", () => {
  it("follows the tags, and never has setup or teardown", () => {
    expect(chosen({})).toEqual(["users/list", "ping", "health"])
    expect(chosen({ includeTags: ["smoke"] })).toEqual(["users/list", "ping"])
    expect(chosen({ includeTags: ["smoke", "slow"] })).toEqual(["users/list"])
    expect(chosen({ includeTags: ["smoke"], excludeTags: ["slow"] })).toEqual([
      "ping",
    ])
    // In the order of the collection.
    expect(chosen({ chosen: ["health", "ping"] })).toEqual(["ping", "health"])
  })

  it("checks a folder as a whole, and keeps what the tags hide", () => {
    const without = toggled(collection, NO_OPTIONS, ["ping"])
    expect(chosen({ chosen: without })).toEqual(["users/list", "health"])
    // Partly checked, it becomes checked.
    const both = toggled(collection, { ...NO_OPTIONS, chosen: without }, [
      "ping",
      "health",
    ])
    expect(chosen({ chosen: both })).toEqual(["users/list", "ping", "health"])
    const smoke = { chosen: both, includeTags: ["smoke"] }
    const none = toggled(collection, { ...NO_OPTIONS, ...smoke }, [
      "users/list",
      "ping",
    ])
    expect(chosen({ ...smoke, chosen: none })).toEqual([])
    expect(chosen({ chosen: none })).toEqual(["health"])
  })

  it("says what will run", () => {
    expect(selectionText(3, collection)).toBe("4 requests")
    expect(selectionText(3, collection, 2)).toBe("4 requests, 2 times")
    expect(selectionText(0, collection)).toBe("0 requests")
    expect(selectionText(1, { hooks: {} }, 1)).toBe("1 request")
    const tags = { includeTags: ["smoke"], excludeTags: ["slow"] }
    expect(tagsText({ ...NO_OPTIONS, ...tags })).toBe("smoke, not slow")
    expect(noMatchText({ ...NO_OPTIONS, includeTags: ["nightly"] })).toBe(
      "No request has the tag nightly.",
    )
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

  const run = (
    states: RunRow["state"][],
    { cancelled = false, stage }: Partial<RunRow & { cancelled: boolean }> = {},
  ) => {
    const rows = states.map((state, at) => ({
      ...{ key: `${at}`, id: `${at}`, state },
      stage: at ? undefined : stage,
    }))
    const result = { summary: { durationMs: 1060 }, cancelled }
    return outcome({ id: 1, rows, running: false, result } as unknown as Run)
      .map(({ text }) => text)
      .join(", ")
  }
  it("says how the run ended", () => {
    expect(run(["passed", "failed", "passed"])).toBe(
      "1 failed, 2 passed in 1.06 s",
    )
    expect(run(["failed", "passed", "skipped"])).toBe(
      "1 failed, 1 passed, 1 skipped",
    )
    expect(run(["failed", "skipped"], { stage: "setup" })).toBe(
      "Setup failed, 1 skipped",
    )
    expect(run(["passed", "cancelled", "skipped"], { cancelled: true })).toBe(
      "Stopped, 1 passed",
    )
  })
})
