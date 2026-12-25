import { describe, it, expect } from "bun:test"
import { buildTimelineEntry } from "../../src/timelineEntry"
import {
  activityCsv,
  activitySend,
  computeFolderActivity,
  failureReason,
} from "../../src/folderActivity"
import type { TimelineEntry } from "../../src/schema"

const request: TimelineEntry["request"] = {
  id: "user/list",
  name: "List Users",
  method: "GET",
  url: "https://api.example.com/users",
  headers: {},
  params: [],
}

function response(status = 200, timeMs = 120, statusText = "OK") {
  return { status, statusText, headers: {}, body: "{}", timeMs, size: 2 }
}

function entry(overrides: Partial<TimelineEntry> = {}): TimelineEntry {
  return { timestamp: 1_000, request, response: response(), ...overrides }
}

function history(entries: Partial<TimelineEntry>[] | null, name = "List") {
  return {
    id: `user/${name}`,
    name,
    method: "GET" as const,
    sends: entries && entries.map((item) => activitySend(entry(item))),
  }
}

/** One request without an environment, unless a test says otherwise. */
function compute(
  entries: Partial<TimelineEntry>[],
  environment: string | null = null,
  maxEntries = 50,
) {
  return computeFolderActivity([history(entries)], environment, maxEntries)
}

const failedAssertion = (message: string) => ({
  evaluated: true,
  results: [
    {
      expression: "status",
      operator: "equals" as const,
      expected: 201,
      actual: 200,
      passed: false,
      message,
    },
  ],
})

const script = (phase: "pre" | "post", message?: string) => ({
  evaluated: true,
  results: [
    {
      phase,
      scope: "request" as const,
      sourceKind: "inline" as const,
      success: message === undefined,
      durationMs: 1,
      logs: [],
      ...(message !== undefined && { error: { name: "Error", message } }),
    },
  ],
})

const tests = (
  results: { name: string; passed: boolean }[],
  error?: string,
) => ({
  evaluated: true,
  results: results.map((result) => ({
    ...result,
    message: "",
    durationMs: 1,
  })),
  logs: [],
  ...(error && { error: { name: "Error", message: error } }),
})

describe("computeFolderActivity", () => {
  it("splits sends by environment", () => {
    const histories = [
      history([
        { envName: "dev", timestamp: 40, response: response(200, 100) },
        { envName: "prod", timestamp: 30, response: response(500) },
        { timestamp: 20, response: response(200, 300) },
      ]),
      history([{ envName: "prod", timestamp: 10 }], "Other"),
    ]
    const dev = computeFolderActivity(histories, "dev", 50)
    expect(dev).toMatchObject({
      sentRequests: 1,
      completed: 1,
      succeeded: 1,
      onlyElsewhere: false,
      failures: [],
    })
    expect(dev.requests).toMatchObject([
      { state: "sent", typicalMs: 100, lastSent: 40 },
      { state: "never-sent", typicalMs: null, lastSent: null },
    ])
    expect(computeFolderActivity(histories, "prod", 50)).toMatchObject({
      sentRequests: 2,
      completed: 2,
      succeeded: 1,
      failures: [{ requestId: "user/List" }],
    })
    expect(computeFolderActivity(histories, null, 50)).toMatchObject({
      sentRequests: 1,
      completed: 1,
      requests: [{ typicalMs: 300 }, { state: "never-sent" }],
    })
  })

  it("tells an environment without sends from a folder without sends", () => {
    expect(compute([{ envName: "prod" }], "dev").onlyElsewhere).toBe(true)
    expect(compute([{ envName: "prod" }], null).onlyElsewhere).toBe(true)
    expect(compute([], "dev").onlyElsewhere).toBe(false)
  })

  it("does not claim a request was never sent when the limit removed sends", () => {
    const sends = [{ envName: "prod" }, { envName: "prod" }]
    expect(compute(sends, "dev", 2)).toMatchObject({
      limited: true,
      requests: [{ state: "no-saved-sends" }],
    })
    expect(compute(sends, "dev", 3)).toMatchObject({
      limited: false,
      requests: [{ state: "never-sent" }],
    })
  })

  it("counts no sends beyond a limit that was lowered", () => {
    const old = { timestamp: 1, response: response(500) }
    expect(compute([{}, {}, old], null, 2)).toMatchObject({
      completed: 2,
      failures: [],
      limited: true,
    })
  })

  it("keeps unreadable history apart from no history", () => {
    const activity = computeFolderActivity(
      [history(null, "Bad"), history([], "Empty")],
      "dev",
      50,
    )
    expect(activity.requests.map(({ state }) => state)).toEqual([
      "unreadable",
      "never-sent",
    ])
    expect(activity).toMatchObject({ sentRequests: 0, onlyElsewhere: false })
  })

  it.each([
    [[300, 100, 200], 200, 300],
    [[400, 100, 1000, 200], 300, 1000],
    [[0], 0, 0],
    [[], null, null],
  ])("takes the median and the slowest of %p", (times, typical, slowest) => {
    const { requests } = compute(
      times.map((timeMs) => ({ response: response(200, timeMs) })),
    )
    expect(requests[0]).toMatchObject({
      typicalMs: typical,
      slowestMs: slowest,
    })
  })

  it("takes times only from 2xx and 3xx responses", () => {
    const { requests, succeeded, completed } = compute([
      { response: response(200, 100) },
      { response: response(302, 300) },
      { response: response(404, 9_000) },
      { response: response(500, 9_000) },
      { response: undefined, error: { message: "timeout" } },
    ])
    expect(requests[0]).toMatchObject({ typicalMs: 200, slowestMs: 300 })
    expect([succeeded, completed]).toEqual([2, 5])
  })

  it("ignores a time that a history file does not hold as a number", () => {
    const broken = { ...response(), timeMs: undefined as unknown as number }
    expect(compute([{ response: broken }]).requests[0]!.typicalMs).toBeNull()
  })

  it("leaves cancelled sends out of times and failures", () => {
    const cancelled = {
      cancelled: true as const,
      ok: false,
      response: response(200, 9_000),
      error: { message: "Request cancelled" },
    }
    expect(
      compute([
        { ...cancelled, timestamp: 1_001 },
        { response: response(200, 100) },
      ]),
    ).toMatchObject({
      completed: 1,
      succeeded: 1,
      failures: [],
      requests: [{ typicalMs: 100, lastSent: 1_001 }],
    })
    expect(compute([cancelled])).toMatchObject({
      sentRequests: 1,
      completed: 0,
      requests: [{ state: "sent", typicalMs: null }],
    })
  })

  it("uses the saved outcome, and works it out for older entries", () => {
    const { succeeded, failures } = compute([
      { ok: false },
      { ok: true },
      {},
      { assertions: failedAssertion("Expected values to be equal") },
      { response: response(404, 1, "Not Found") },
      { response: undefined, error: { message: "timeout" } },
    ])
    expect(succeeded).toBe(2)
    expect(failures.map(({ reason }) => reason)).toEqual([
      "Check failed",
      "Assertion failed: Expected values to be equal",
      "404 Not Found",
      "timeout",
    ])
  })

  it("lists the 5 newest failures of the folder, newest first", () => {
    const failed = (timestamp: number) => ({
      timestamp,
      response: response(500),
    })
    const activity = computeFolderActivity(
      [
        history([failed(90), failed(50), failed(10)], "A"),
        history([failed(80), { timestamp: 75 }, failed(70), failed(60)], "B"),
      ],
      null,
      50,
    )
    expect(
      activity.failures.map(({ name, timestamp }) => [name, timestamp]),
    ).toEqual([
      ["A", 90],
      ["B", 80],
      ["B", 70],
      ["B", 60],
      ["A", 50],
    ])
  })

  it("keeps no request or response content in memory", () => {
    const send = activitySend(
      entry({
        id: "send-1",
        envName: "dev",
        request: { ...request, body: "request body" },
        response: { ...response(), body: "response body" },
      }),
    )
    expect(send).toEqual({
      key: "send-1",
      timestamp: 1_000,
      source: "manual",
      envName: "dev",
      cancelled: false,
      timeMs: 120,
    })
    // Older entries have no ID.
    expect(activitySend(entry()).key).toBe("1000")
  })
})

describe("activityCsv", () => {
  const csv = (
    histories: Parameters<typeof computeFolderActivity>[0],
    environment: string | null,
    maxEntries = 50,
  ) =>
    activityCsv(
      computeFolderActivity(histories, environment, maxEntries).requests,
      environment,
    )
  const header =
    "\uFEFFenvironment,request,method,state,results,succeeded,median_ms,slowest_ms,last_sent,last_failure"

  it("writes one row per request with its own counts and newest failure", () => {
    const dev = { envName: "dev" }
    expect(
      csv(
        [
          history([
            { ...dev, timestamp: 4_000, cancelled: true },
            { ...dev, timestamp: 3_000, response: response(500, 9, "Newest") },
            { ...dev, timestamp: 2_000, response: response(200, 101) },
            { ...dev, timestamp: 1_500, response: response(200, 200) },
            { ...dev, timestamp: 1_000, response: response(500, 9, "Older") },
          ]),
          history([], "Unsent"),
          history([{ envName: "prod" }], "Elsewhere"),
          history(null, "Broken"),
        ],
        "dev",
      ).split("\r\n"),
    ).toEqual([
      header,
      "dev,List,GET,sent,4,2,151,200,1970-01-01T00:00:04.000Z,500 Newest",
      "dev,Unsent,GET,never sent,0,0,,,,",
      "dev,Elsewhere,GET,never sent,0,0,,,,",
      "dev,Broken,GET,unreadable,,,,,,",
      "",
    ])
    expect(csv([history([{ envName: "prod" }])], null, 1)).toContain(
      "No environment,List,GET,no saved sends,0,0,,,,",
    )
  })

  it("leaves URLs out of the failure reasons", () => {
    const reason = (message: string) =>
      csv([history([{ error: { message } }])], null)
        .split("\r\n")[1]!
        .split("Z,")[1]
    expect(
      reason('requests.send: invalid url "api/x?token=a"b": not a URL'),
    ).toBe("requests.send: invalid url")
    expect(reason("Cannot reach https://user:pw@host/x?token=a now")).toBe(
      "Cannot reach <url> now",
    )
    // A long text without a URL must not freeze the export.
    const start = performance.now()
    expect(reason("a".repeat(200_000))).toHaveLength(200_000)
    expect(performance.now() - start).toBeLessThan(1_000)
  })

  it("quotes separators and keeps text from running as a formula", () => {
    const rows = csv(
      [
        history([{ error: { message: '=SUM("a"),1' } }], "a,b"),
        history([], "@SUM"),
        history([], "=1"),
        history([], "+1"),
        history([], "-1"),
        history([], "東京"),
      ],
      null,
    )
    expect(rows).toContain('"a,b"')
    expect(csv([history([])], "\t =1")).toContain("\r\n'\t =1,List")
    expect(rows).toContain(`,"'=SUM(""a""),1"\r\n`)
    for (const name of ["'@SUM", "'=1", "'+1", "'-1", "東京"])
      expect(rows).toContain(`,${name},GET`)
  })
})

describe("failureReason", () => {
  const everything = {
    response: response(500, 1, "Internal Server Error"),
    assertions: failedAssertion("Expected a string"),
    tests: tests([{ name: "returns 20 items", passed: false }]),
    scripts: script("post", "post broke"),
  }
  const ok = { ...everything, response: response() }

  it.each<[string, Partial<TimelineEntry>]>([
    ["socket closed", { ...everything, error: { message: "socket closed" } }],
    ["Request failed", { response: undefined, error: { message: "" } }],
    [
      "Pre script failed: pre broke",
      {
        response: undefined,
        error: { message: "pre broke" },
        scripts: script("pre", "pre broke"),
      },
    ],
    ["500 Internal Server Error", everything],
    ["500", { response: response(500, 1, "") }],
    ["500", { response: { ...response(500), statusText: undefined! } }],
    ["Assertion failed: Expected a string", ok],
    ["Test failed: returns 20 items", { ...ok, assertions: undefined }],
    [
      "Test script error: test is broken",
      { tests: tests([{ name: "ran", passed: true }], "test is broken") },
    ],
    [
      "Post script failed: post broke",
      { scripts: script("post", "post broke") },
    ],
    ["Check failed", { ok: false }],
  ])("says %p", (reason, overrides) => {
    expect(failureReason(entry(overrides))).toBe(reason)
  })

  it("reports a pre script whose values could not be saved", () => {
    const scripts = script("pre")
    const saved = {
      ...scripts,
      results: [
        {
          ...scripts.results[0]!,
          persistence: [
            {
              variable: "token",
              target: "secret" as const,
              operation: "set" as const,
              status: "failed" as const,
            },
          ],
        },
      ],
    }
    expect(failureReason(entry({ scripts: saved }))).toBe("Pre script failed")
    // The request was sent, so its own error comes first.
    expect(
      failureReason(
        entry({
          scripts: saved,
          response: undefined,
          error: { message: "timeout" },
        }),
      ),
    ).toBe("timeout")
  })

  it("keeps the reason on one line without terminal control characters", () => {
    expect(
      failureReason(
        entry({
          error: { message: "\x1b[31mfirst\x1b[0m\r\n\tsecond\x07\x9b2J" },
        }),
      ),
    ).toMatch(/^first second(2J)?$/)
  })

  it("names no failed capture, which history does not hold", () => {
    const failed = buildTimelineEntry(
      { ...request, timeout: 0 },
      {
        status: "done",
        response: response(),
        execution: {
          captures: {
            evaluated: true,
            results: [
              {
                variable: "id",
                expression: "body.id",
                success: false,
                failureReason: "missing",
                message: "missing",
              },
            ],
          },
        },
      },
    )
    expect(failed.ok).toBe(false)
    expect(activitySend(failed).failure).toBe("Check failed")
  })
})
