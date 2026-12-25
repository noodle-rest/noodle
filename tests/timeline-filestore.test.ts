import { describe, it, expect, beforeEach, afterEach, spyOn } from "bun:test"
import {
  access,
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  rm,
  readFile,
  stat,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  loadTimeline,
  loadTimelineBody,
  saveTimelineEntry,
  moveTimeline,
  renameTimelineEnvironment,
  flushTimelines,
  pruneTimeline,
  clearTimelineForRequest,
  clearAllTimeline,
} from "../src/filestore/timeline"
import type { TimelineEntry } from "../src/schema"
import * as replace from "../src/replaceFile"

let dir: string

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "noodle-tl-"))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

function makeEntry(over: Partial<TimelineEntry> = {}): TimelineEntry {
  return {
    timestamp: Date.now(),
    request: {
      id: "req-1",
      name: "test",
      method: "GET",
      url: "https://example.com",
      headers: {},
      params: [],
    },
    ...over,
  }
}

describe("loadTimeline", () => {
  it("round-trips timings and transfer sizes alongside older entries", async () => {
    const response = {
      status: 200,
      statusText: "OK",
      headers: {},
      body: "ok",
      timeMs: 12.5,
      size: 2,
    }
    const timings = {
      ttfbMs: 8.25,
      downloadMs: 4,
      legs: [
        { status: 302, ttfbMs: 3 },
        { status: 200, ttfbMs: 5 },
      ],
    }
    const transfer = { wireBytes: 22, decodedBytes: 2, encoding: "gzip" }
    await saveTimelineEntry(dir, "req-1", makeEntry({ timestamp: 1, response }))
    await saveTimelineEntry(
      dir,
      "req-1",
      makeEntry({ timestamp: 2, response: { ...response, timings, transfer } }),
    )
    const entries = await loadTimeline(dir, "req-1")
    const current = entries.find((entry) => entry.timestamp === 2)!
    const older = entries.find((entry) => entry.timestamp === 1)!
    expect(current.response).toMatchObject({ timings, transfer })
    expect(older.response).toMatchObject(response)
    expect(older.response).not.toHaveProperty("timings")
    expect(older.response).not.toHaveProperty("transfer")
  })

  it("round-trips inherited test errors and origins alongside legacy history", async () => {
    const source = { scope: "collection" as const, path: "settings.yml" }
    const error = { name: "Error", message: "root", source }
    const entry = makeEntry({
      tests: {
        evaluated: true,
        results: [
          {
            name: "inherited",
            passed: true,
            message: "Test passed",
            durationMs: 1,
            source,
          },
        ],
        logs: [{ level: "log", message: "diagnostic", source }],
        error,
        errors: [
          error,
          {
            name: "Error",
            message: "folder",
            source: { scope: "folder", path: "nested/folder.yml" },
          },
        ],
      },
    })
    await saveTimelineEntry(dir, "inherited", makeEntry())
    await saveTimelineEntry(dir, "inherited", entry)
    const loaded = await loadTimeline(dir, "inherited")
    expect(loaded[0]?.tests).toEqual(entry.tests)
    expect(loaded[1]?.tests).toBeUndefined()
  })
  it("returns empty array when no timeline file exists", async () => {
    const result = await loadTimeline(dir, "req-1")
    expect(result).toEqual([])
  })

  it("returns entries from existing timeline file", async () => {
    const entry = makeEntry({ timestamp: 1000 })
    await saveTimelineEntry(dir, "req-id", entry)
    const result = await loadTimeline(dir, "req-id")
    expect(result).toHaveLength(1)
    expect(result[0].timestamp).toBe(1000)
    expect(result[0].request.method).toBe("GET")
  })

  it("returns multiple entries in newest-first order", async () => {
    await saveTimelineEntry(dir, "req-id", makeEntry({ timestamp: 100 }))
    await saveTimelineEntry(dir, "req-id", makeEntry({ timestamp: 200 }))
    await saveTimelineEntry(dir, "req-id", makeEntry({ timestamp: 300 }))
    const result = await loadTimeline(dir, "req-id")
    expect(result.map((e) => e.timestamp)).toEqual([300, 200, 100])
  })

  it("returns empty array for unparseable YAML", async () => {
    const { mkdir, writeFile } = await import("node:fs/promises")
    const { join } = await import("node:path")
    await mkdir(join(dir, ".timeline"), { recursive: true })
    await writeFile(join(dir, ".timeline", "bad.yml"), "{: invalid", "utf8")
    await expect(loadTimeline(dir, "bad")).rejects.toThrow(
      "filestore.loadTimeline: failed to load timeline",
    )
  })

  it("migrates legacy object-form params", async () => {
    const { mkdir, writeFile } = await import("node:fs/promises")
    await mkdir(join(dir, ".timeline"), { recursive: true })
    await writeFile(
      join(dir, ".timeline", "legacy.yml"),
      `- timestamp: 1\n  request:\n    id: legacy\n    name: Legacy\n    method: GET\n    url: https://example.com\n    headers: {}\n    params:\n      q: hello\n      disabled:\n        value: no\n        enabled: false\n      count: 42\n`,
      "utf8",
    )

    const result = await loadTimeline(dir, "legacy")
    expect(result[0]?.request.params).toEqual([
      { name: "q", value: "hello", enabled: true },
      { name: "disabled", value: "no", enabled: false },
    ])
  })

  it("preserves array-form params during migration", async () => {
    const entry = makeEntry({
      request: {
        ...makeEntry().request,
        params: [{ name: "q", value: "hello", enabled: true }],
      },
    })
    await saveTimelineEntry(dir, "array", entry)

    const result = await loadTimeline(dir, "array")
    expect(result[0]?.request.params).toEqual(entry.request.params)
  })

  it("keeps an exact 10KB legacy request body available", async () => {
    const { mkdir, writeFile } = await import("node:fs/promises")
    const body = "x".repeat(10_000)
    await mkdir(join(dir, ".timeline"), { recursive: true })
    await writeFile(
      join(dir, ".timeline", "legacy-full.yml"),
      `- timestamp: 1\n  request:\n    id: legacy\n    name: Legacy\n    method: GET\n    url: https://example.com\n    headers: {}\n    params: []\n    body: ${body}\n`,
      "utf8",
    )

    const result = await loadTimeline(dir, "legacy-full")
    expect(result[0]?.request.body).toBe(body)
    expect(result[0]?.request.bodyTruncated).toBeUndefined()
  })

  it("keeps the truncation flag of a stream body stored in a sidecar", async () => {
    const entry = makeEntry({
      response: {
        status: 200,
        statusText: "OK",
        headers: {},
        body: "y".repeat(20_000),
        bodyTruncated: true,
        timeMs: 1,
        size: 20_000,
      },
    })
    await saveTimelineEntry(dir, "stream", entry)

    const [loaded] = await loadTimeline(dir, "stream")
    expect(loaded?.response?.bodyRef).toBeDefined()
    expect(loaded?.response?.bodyTruncated).toBe(true)
  })
})

describe("saveTimelineEntry", () => {
  it("round-trips bounded script diagnostics alongside legacy entries", async () => {
    const oversized = "🙂".repeat(3_000)
    const entry = makeEntry({
      scripts: {
        evaluated: true,
        results: [
          {
            phase: "post",
            scope: "request",
            sourceKind: "inline",
            success: false,
            durationMs: 7,
            logs: [
              { level: "info", message: "ready" },
              { level: "error", message: oversized },
              { level: "info", message: "omitted" },
            ],
            error: { name: oversized, message: oversized, line: 3, column: 4 },
            requests: [
              {
                kind: "saved",
                requestId: "login",
                depth: 1,
                method: "POST",
                url: oversized,
                status: 401,
                durationMs: 5,
                success: false,
                failureCategories: ["http"],
                error: { name: "Error", message: oversized },
              },
            ],
            persistence: [
              {
                variable: "TOKEN",
                operation: "set",
                target: "secret",
                status: "failed",
                error: { name: "Error", message: oversized },
              },
            ],
          },
        ],
      },
    })
    entry.tests = {
      evaluated: true,
      results: [],
      logs: entry.scripts!.results[0]!.logs,
      invocations: [{ ...entry.scripts!.results[0]!, phase: "tests" }],
    }
    await saveTimelineEntry(dir, "scripts", makeEntry())
    const persisted = await saveTimelineEntry(dir, "scripts", entry)
    const loaded = await loadTimeline(dir, "scripts")

    expect(loaded[0]?.scripts).toEqual(persisted.scripts)
    expect(loaded[0]?.tests?.logs).toEqual(persisted.scripts?.results[0]?.logs)
    expect(loaded[0]?.tests?.invocations?.[0]?.logs).toEqual(
      persisted.scripts?.results[0]?.logs,
    )
    expect(loaded[1]?.scripts).toBeUndefined()
    expect(loaded[0]?.scripts?.results[0]).toMatchObject({
      phase: "post",
      success: false,
      durationMs: 7,
      logs: [
        { level: "info", message: "ready" },
        { level: "warn", message: "[TRUNCATED]" },
      ],
      error: {
        name: "[TRUNCATED]",
        message: "[TRUNCATED]",
        line: 3,
        column: 4,
      },
      persistence: [{ error: { name: "Error", message: "[TRUNCATED]" } }],
      requests: [
        {
          requestId: "login",
          url: "[TRUNCATED]",
          success: false,
          error: { message: "[TRUNCATED]" },
        },
      ],
    })
    expect(
      await readFile(join(dir, ".timeline", "scripts.yml"), "utf8"),
    ).not.toContain(oversized)
    expect(entry.scripts?.results[0]?.logs).toHaveLength(3)
    expect(entry.scripts?.results[0]?.error?.message).toBe(oversized)
  })

  it("stores bodies larger than 10KB in compressed sidecars", async () => {
    const requestBody = "request-".repeat(2_000)
    const responseBody = JSON.stringify({ data: "response-".repeat(2_000) })
    const entry = makeEntry({
      request: { ...makeEntry().request, body: requestBody },
      response: {
        status: 200,
        statusText: "OK",
        headers: {},
        body: responseBody,
        timeMs: 1,
        size: new TextEncoder().encode(responseBody).length,
      },
    })

    const persisted = await saveTimelineEntry(dir, "large", entry)
    expect(persisted.request.body).toBeUndefined()
    expect(persisted.request.bodyRef).toBeDefined()
    expect(persisted.response?.body).toBeUndefined()
    expect(persisted.response?.bodyRef).toBeDefined()

    const loaded = await loadTimeline(dir, "large")
    expect(
      await loadTimelineBody(dir, "large", loaded[0]!.request.bodyRef!),
    ).toBe(requestBody)
    expect(
      await loadTimelineBody(dir, "large", loaded[0]!.response!.bodyRef!),
    ).toBe(responseBody)
  })

  it("truncates assertion values larger than 10KB", async () => {
    const value = { payload: "x".repeat(10_001) }
    const entry = makeEntry({
      assertions: {
        evaluated: true,
        results: [
          {
            expression: "body",
            operator: "equals",
            expected: value,
            actual: value,
            passed: true,
            message: "Assertion passed",
          },
        ],
      },
    })

    const persisted = await saveTimelineEntry(dir, "large-assertion", entry)

    expect(persisted.assertions?.results[0]?.expected).toBe("[TRUNCATED]")
    expect(persisted.assertions?.results[0]?.actual).toBe("[TRUNCATED]")
    expect(entry.assertions?.results[0]?.actual).toEqual(value)
    expect(
      await readFile(join(dir, ".timeline", "large-assertion.yml"), "utf8"),
    ).not.toContain(value.payload)
  })

  it("creates .timeline dir and writes YAML file", async () => {
    const entry = makeEntry({ timestamp: 42 })
    await saveTimelineEntry(dir, "req-a", entry)
    const filePath = join(dir, ".timeline", "req-a.yml")
    const content = await readFile(filePath, "utf8")
    expect(content).toContain("timestamp: 42")
    expect(content).toContain("method: GET")
  })

  it("self-heals a corrupt timeline file on save", async () => {
    const { mkdir, writeFile } = await import("node:fs/promises")
    await mkdir(join(dir, ".timeline"), { recursive: true })
    await writeFile(join(dir, ".timeline", "corrupt.yml"), "{: invalid", "utf8")

    await saveTimelineEntry(dir, "corrupt", makeEntry({ timestamp: 42 }))

    const result = await loadTimeline(dir, "corrupt")
    expect(result).toHaveLength(1)
    expect(result[0]?.timestamp).toBe(42)
  })

  it("appends new entry as first in list (newest first)", async () => {
    await saveTimelineEntry(dir, "req-1", makeEntry({ timestamp: 1 }))
    await saveTimelineEntry(dir, "req-1", makeEntry({ timestamp: 2 }))
    const result = await loadTimeline(dir, "req-1")
    expect(result).toHaveLength(2)
    expect(result[0].timestamp).toBe(2)
    expect(result[1].timestamp).toBe(1)
  })

  it("caps entries at maxEntries", async () => {
    for (let i = 0; i < 10; i++) {
      await saveTimelineEntry(dir, "req-cap", makeEntry({ timestamp: i }), 3)
    }
    const result = await loadTimeline(dir, "req-cap")
    expect(result).toHaveLength(3)
    expect(result[0].timestamp).toBe(9)
    expect(result[1].timestamp).toBe(8)
    expect(result[2].timestamp).toBe(7)
  })

  it("removes sidecars for entries evicted by retention", async () => {
    const body = "x".repeat(12_000)
    const first = await saveTimelineEntry(
      dir,
      "evict",
      makeEntry({ request: { ...makeEntry().request, body } }),
      1,
    )
    await saveTimelineEntry(dir, "evict", makeEntry({ timestamp: 2 }), 1)
    await expect(
      loadTimelineBody(dir, "evict", first.request.bodyRef!),
    ).rejects.toThrow()
  })

  it("uses default max of 50 when not specified", async () => {
    for (let i = 0; i < 60; i++) {
      await saveTimelineEntry(dir, "req-cap50", makeEntry({ timestamp: i }))
    }
    const result = await loadTimeline(dir, "req-cap50")
    expect(result).toHaveLength(50)
    expect(result[0].timestamp).toBe(59)
    expect(result[49].timestamp).toBe(10)
  })

  it("serializes saves with retention pruning", async () => {
    await saveTimelineEntry(dir, "racing", makeEntry({ timestamp: 1 }), 10)
    await saveTimelineEntry(dir, "racing", makeEntry({ timestamp: 2 }), 10)
    const completedBody = "completed-".repeat(2_000)

    await Promise.all([
      saveTimelineEntry(
        dir,
        "racing",
        makeEntry({
          timestamp: 3,
          request: { ...makeEntry().request, body: completedBody },
        }),
        10,
      ),
      pruneTimeline(dir, 1),
    ])

    const result = await loadTimeline(dir, "racing")
    expect(result.map((entry) => entry.timestamp)).toEqual([3])
    expect(result[0]?.request.bodyRef).toBeDefined()
    await expect(
      loadTimelineBody(dir, "racing", result[0]!.request.bodyRef!),
    ).resolves.toBe(completedBody)
  })

  it("persists full entry data including response and error", async () => {
    const entry = makeEntry({
      timestamp: 500,
      envName: "dev",
      request: {
        id: "full",
        name: "Full test",
        method: "POST",
        url: "https://api.example.com/data",
        headers: {
          "content-type": { value: "application/json", enabled: true },
        },
        params: [{ name: "q", value: "test", enabled: true }],
        body: '{"key":"val"}',
        auth: { type: "bearer", token: "tok" },
      },
      response: {
        status: 201,
        statusText: "Created",
        headers: { "x-request-id": "abc" },
        body: '{"id":1}',
        timeMs: 42,
        size: 11,
      },
    })
    await saveTimelineEntry(dir, "full", entry)
    const result = await loadTimeline(dir, "full")
    expect(result).toHaveLength(1)
    expect(result[0].envName).toBe("dev")
    expect(result[0].response?.status).toBe(201)
    expect(result[0].response?.timeMs).toBe(42)
    expect(result[0].response?.body).toBe('{"id":1}')
    expect(result[0].request.auth).toEqual({ type: "bearer", token: "tok" })
  })

  it("persists error entry", async () => {
    const entry = makeEntry({
      timestamp: 999,
      error: { message: "Connection refused" },
    })
    await saveTimelineEntry(dir, "err", entry)
    const result = await loadTimeline(dir, "err")
    expect(result).toHaveLength(1)
    expect(result[0].error?.message).toBe("Connection refused")
    expect(result[0].response).toBeUndefined()
  })

  it("persists network activity", async () => {
    const network = [
      {
        timeMs: 0,
        type: "request" as const,
        message: "GET https://example.com",
      },
      { timeMs: 5, type: "complete" as const, message: "Completed in 5ms" },
    ]
    await saveTimelineEntry(
      dir,
      "network",
      makeEntry({
        network,
      }),
    )
    const result = await loadTimeline(dir, "network")
    expect(result[0]?.network).toEqual(network)
  })

  it("isolates entries per request id", async () => {
    await saveTimelineEntry(dir, "req-a", makeEntry({ timestamp: 1 }))
    await saveTimelineEntry(dir, "req-b", makeEntry({ timestamp: 2 }))
    const a = await loadTimeline(dir, "req-a")
    const b = await loadTimeline(dir, "req-b")
    expect(a).toHaveLength(1)
    expect(a[0].timestamp).toBe(1)
    expect(b).toHaveLength(1)
    expect(b[0].timestamp).toBe(2)
  })
})

describe("pruneTimeline", () => {
  it("prunes nested request histories and removes evicted sidecars", async () => {
    const body = "x".repeat(12_000)
    const evicted = await saveTimelineEntry(
      dir,
      "folder/request",
      makeEntry({
        timestamp: 1,
        request: { ...makeEntry().request, body },
      }),
      10,
    )
    await saveTimelineEntry(
      dir,
      "folder/request",
      makeEntry({ timestamp: 2 }),
      10,
    )

    await pruneTimeline(dir, 1)

    expect(
      (await loadTimeline(dir, "folder/request")).map(
        (entry) => entry.timestamp,
      ),
    ).toEqual([2])
    await expect(
      loadTimelineBody(dir, "folder/request", evicted.request.bodyRef!),
    ).rejects.toThrow()
  })

  it("clears all history when retention is zero", async () => {
    await saveTimelineEntry(dir, "one", makeEntry({ timestamp: 1 }))
    await saveTimelineEntry(dir, "folder/two", makeEntry({ timestamp: 2 }))

    await pruneTimeline(dir, 0)

    expect(await loadTimeline(dir, "one")).toEqual([])
    expect(await loadTimeline(dir, "folder/two")).toEqual([])
  })

  it("does nothing when the timeline directory does not exist", async () => {
    await pruneTimeline(dir, 5)
    expect(await loadTimeline(dir, "missing")).toEqual([])
  })

  it("rejects invalid retention limits", async () => {
    await expect(pruneTimeline(dir, -1)).rejects.toThrow(
      "max entries must be a non-negative integer",
    )
  })
})

describe("clearTimelineForRequest", () => {
  it("clears entries leaving empty array in YAML", async () => {
    await saveTimelineEntry(dir, "req-clr", makeEntry({ timestamp: 1 }))
    await saveTimelineEntry(dir, "req-clr", makeEntry({ timestamp: 2 }))
    await clearTimelineForRequest(dir, "req-clr")
    const result = await loadTimeline(dir, "req-clr")
    expect(result).toEqual([])
  })

  it("does not affect other request timelines", async () => {
    await saveTimelineEntry(dir, "keep", makeEntry({ timestamp: 1 }))
    await saveTimelineEntry(dir, "clear", makeEntry({ timestamp: 2 }))
    await clearTimelineForRequest(dir, "clear")
    const keep = await loadTimeline(dir, "keep")
    expect(keep).toHaveLength(1)
  })

  it("no-op when no timeline file exists", async () => {
    await clearTimelineForRequest(dir, "nonexistent")
    const result = await loadTimeline(dir, "nonexistent")
    expect(result).toEqual([])
  })
})

describe("clearAllTimeline", () => {
  it("clears all per-request timeline files", async () => {
    await saveTimelineEntry(dir, "req-a", makeEntry({ timestamp: 1 }))
    await saveTimelineEntry(dir, "req-b", makeEntry({ timestamp: 2 }))
    await clearAllTimeline(dir)
    const a = await loadTimeline(dir, "req-a")
    const b = await loadTimeline(dir, "req-b")
    expect(a).toEqual([])
    expect(b).toEqual([])
  })

  it("no-op when .timeline directory does not exist", async () => {
    await clearAllTimeline(dir)
    // should not throw
  })
})

describe("moveTimeline", () => {
  const LARGE = "x".repeat(20_000)
  const sent = (id: string, body: string, timestamp = 1) =>
    makeEntry({
      timestamp,
      request: { ...makeEntry().request, id },
      response: {
        status: 200,
        statusText: "OK",
        headers: {},
        body,
        timeMs: 1,
        size: body.length,
      },
    })
  const save = (id: string, body: string, timestamp?: number) =>
    saveTimelineEntry(dir, id, sent(id, body, timestamp))
  const exists = (path: string) =>
    access(join(dir, path)).then(
      () => true,
      () => false,
    )

  it("moves entries and large bodies, replacing a deleted request's history", async () => {
    await save("users/get", LARGE, 1)
    await save("users/get", "small", 2)
    await save("archive/get-user", "y".repeat(20_000), 3)
    await moveTimeline(dir, "users/get", "archive/get-user")

    const entries = await loadTimeline(dir, "archive/get-user")
    expect(entries.map((entry) => entry.timestamp)).toEqual([2, 1])
    expect(entries.map((entry) => entry.request.id)).toEqual([
      "archive/get-user",
      "archive/get-user",
    ])
    const ref = entries[1]!.response!.bodyRef!
    expect(await loadTimelineBody(dir, "archive/get-user", ref)).toBe(LARGE)
    expect(
      await readdir(join(dir, ".timeline/archive/get-user.yml.bodies")),
    ).toEqual([ref.file])
    expect(await readdir(join(dir, ".timeline/users"))).toEqual([])
    expect((await readdir(join(dir, ".timeline/archive"))).sort()).toEqual([
      "get-user.yml",
      "get-user.yml.bodies",
    ])
  })

  it("keeps the history of a folder named like a body directory", async () => {
    await save("get", LARGE)
    await save("get.yml.bodies/a", LARGE)
    await save("list.yml.bodies/b", LARGE)
    await save("get.yml.bodies/deadbeef-response.gz/c", LARGE)
    await save("list.yml.bodies/deadbeef-response.gz/d", LARGE)
    await moveTimeline(dir, "get", "list")
    await moveTimeline(dir, "list.yml.bodies/b", "get")
    for (const id of [
      "list",
      "get.yml.bodies/a",
      "get",
      "get.yml.bodies/deadbeef-response.gz/c",
      "list.yml.bodies/deadbeef-response.gz/d",
    ]) {
      const [entry] = await loadTimeline(dir, id)
      const ref = entry!.response!.bodyRef!
      expect(await loadTimelineBody(dir, id, ref)).toBe(LARGE)
    }
    await moveTimeline(dir, "unsent", "list")
    expect(await loadTimeline(dir, "list")).toEqual([])
    expect(await loadTimeline(dir, "get.yml.bodies/a")).toHaveLength(1)
  })

  it("leaves no foreign history when the renamed request was never sent", async () => {
    await save("new", LARGE)
    await moveTimeline(dir, "old", "new")
    expect(await loadTimeline(dir, "new")).toEqual([])
    expect(await exists(".timeline/new.yml.bodies")).toBe(false)
  })

  it.each(["unreadable", "blocked", "publish"] as const)(
    "keeps the old history when the move fails: %s",
    async (failure) => {
      await save("old", LARGE)
      const path = join(dir, ".timeline/old.yml")
      if (failure === "unreadable") await writeFile(path, "entries: [")
      if (failure === "blocked")
        await mkdir(join(dir, ".timeline/new.yml/keep"), { recursive: true })
      const original = replace.replaceFile
      const spy = spyOn(replace, "replaceFile").mockImplementation(
        (from, to, ...rest) =>
          failure === "publish" && to.endsWith("new.yml")
            ? Promise.reject(new Error("disk full"))
            : original(from, to, ...rest),
      )
      const before = await readFile(path, "utf8")
      const bodies = await readdir(`${path}.bodies`)
      try {
        await expect(moveTimeline(dir, "old", "new")).rejects.toThrow(
          "failed to move timeline",
        )
        expect(await readFile(path, "utf8")).toBe(before)
        expect(await readdir(`${path}.bodies`)).toEqual(bodies)
        expect(bodies).toHaveLength(1)
        // A send that finishes now must not overwrite the kept file.
        if (failure === "unreadable") {
          await saveTimelineEntry(dir, "old", sent("old", "late"), 50, 0)
          expect(await readFile(path, "utf8")).toBe(before)
          expect(await loadTimeline(dir, "new")).toHaveLength(1)
        }
        expect(
          (await readdir(join(dir, ".timeline"))).filter((name) =>
            /^new\.yml\.bodies$|\.tmp$/.test(name),
          ),
        ).toEqual([])
      } finally {
        spy.mockRestore()
      }
    },
  )

  it("does not show a deleted request's history when the move fails", async () => {
    await save("new", LARGE)
    await mkdir(join(dir, ".timeline"), { recursive: true })
    await writeFile(join(dir, ".timeline/old.yml"), "entries: [")
    await expect(moveTimeline(dir, "old", "new")).rejects.toThrow()
    expect(await loadTimeline(dir, "new")).toEqual([])
    expect(await exists(".timeline/new.yml.bodies")).toBe(false)
  })

  it.each([false, true])(
    "keeps history when renaming back after a failed move (sent meanwhile: %p)",
    async (sentMeanwhile) => {
      await save("old", LARGE)
      const original = replace.replaceFile
      const spy = spyOn(replace, "replaceFile").mockImplementationOnce(() =>
        Promise.reject(new Error("disk full")),
      )
      try {
        await expect(moveTimeline(dir, "old", "new")).rejects.toThrow()
      } finally {
        spy.mockRestore()
      }
      expect(replace.replaceFile).toBe(original)
      await moveTimeline(dir, "new", "newer")
      if (sentMeanwhile) {
        await save("newer", "meanwhile", 2)
        await expect(moveTimeline(dir, "newer", "old")).rejects.toThrow()
        expect(await loadTimeline(dir, "newer")).toHaveLength(1)
      } else await moveTimeline(dir, "newer", "old")
      const [entry] = await loadTimeline(dir, "old")
      expect(
        await loadTimelineBody(dir, "old", entry!.response!.bodyRef!),
      ).toBe(LARGE)
    },
  )

  it("saves a late send with the request that started it, also after an ID is reused", async () => {
    const saveSentAt = (id: string, timestamp: number, sentAt: number) =>
      saveTimelineEntry(dir, id, sent(id, LARGE, timestamp), 50, sentAt)
    const timestamps = async (id: string) =>
      (await loadTimeline(dir, id)).map((entry) => entry.timestamp)
    const clock = spyOn(Date, "now")
    try {
      await save("a", "first", 1)
      clock.mockReturnValue(100)
      await moveTimeline(dir, "a", "b")
      // Another request uses "a" and is renamed as well.
      clock.mockReturnValue(200)
      await moveTimeline(dir, "a", "c")
      clock.mockReturnValue(300)
      await moveTimeline(dir, "b", "d")

      const persisted = await saveSentAt("a", 2, 50)
      expect(persisted.request.id).toBe("d")
      const ref = (await loadTimeline(dir, "d"))[0]!.response!.bodyRef!
      expect(await loadTimelineBody(dir, "d", ref)).toBe(LARGE)
      await saveSentAt("a", 3, 150)
      await saveSentAt("a", 4, 250)
      await save("a", "no start time", 5)
      expect(await timestamps("d")).toEqual([2, 1])
      expect(await timestamps("c")).toEqual([3])
      expect(await timestamps("a")).toEqual([5, 4])
    } finally {
      clock.mockRestore()
    }
  })

  it.each(["../outside", "/tmp/x", ".hidden/x", "a//b", ""])(
    "rejects the unsafe ID %j",
    async (id) => {
      await save("old", "body")
      await expect(moveTimeline(dir, "old", id)).rejects.toThrow()
      await expect(moveTimeline(dir, id, "new")).rejects.toThrow()
      expect(await loadTimeline(dir, "old")).toHaveLength(1)
    },
  )
})

describe("renameTimelineEnvironment", () => {
  const save = (id: string, envName?: string, sentAt?: number, body = "{}") =>
    saveTimelineEntry(
      dir,
      id,
      makeEntry({
        envName,
        request: { ...makeEntry().request, id },
        response: {
          status: 200,
          statusText: "OK",
          headers: {},
          body,
          timeMs: 1,
          size: body.length,
        },
      }),
      50,
      sentAt,
    )
  const names = async (id: string) =>
    (await loadTimeline(dir, id)).map((entry) => entry.envName)

  it("changes only the name, in every request and for that environment only", async () => {
    const large = "x".repeat(20_000)
    await save("users/get", "dev", undefined, large)
    await save("users/get", "prod")
    await save("users/get")
    await save("list", "dev")
    await save("other", "prod")
    const before = await loadTimeline(dir, "users/get")
    const other = await readFile(join(dir, ".timeline/other.yml"), "utf8")
    await renameTimelineEnvironment(dir, "dev", "development")

    const after = await loadTimeline(dir, "users/get")
    expect(after).toEqual([
      before[0]!,
      before[1]!,
      { ...before[2]!, envName: "development" },
    ])
    const ref = after[2]!.response!.bodyRef!
    expect(await loadTimelineBody(dir, "users/get", ref)).toBe(large)
    expect(await names("list")).toEqual(["development"])
    expect(await readFile(join(dir, ".timeline/other.yml"), "utf8")).toBe(other)
  })

  it.skipIf(process.platform === "win32")(
    "keeps the permissions of a private history file, also for a request rename",
    async () => {
      const mode = async (id: string) =>
        (await stat(join(dir, `.timeline/${id}.yml`))).mode & 0o777
      await save("list", "dev")
      await chmod(join(dir, ".timeline/list.yml"), 0o600)
      await renameTimelineEnvironment(dir, "dev", "development")
      expect(await mode("list")).toBe(0o600)
      await moveTimeline(dir, "list", "moved")
      expect(await mode("moved")).toBe(0o600)
    },
  )

  it("includes a folder named like a body directory", async () => {
    await save("get", "dev", undefined, "x".repeat(20_000))
    await save("get.yml.bodies/a", "dev")
    await renameTimelineEnvironment(dir, "dev", "development")
    expect(await names("get.yml.bodies/a")).toEqual(["development"])
  })

  it("waits for running history updates before a quit", async () => {
    await save("a", "dev")
    await save("b", "dev")
    void renameTimelineEnvironment(dir, "dev", "development")
    await flushTimelines()
    expect([await names("a"), await names("b")]).toEqual([
      ["development"],
      ["development"],
    ])
  })

  it("does nothing without history", async () => {
    await renameTimelineEnvironment(dir, "dev", "development")
    expect(await loadTimeline(dir, "list")).toEqual([])
  })

  it("follows a send that was running, also after the old name is reused", async () => {
    const clock = spyOn(Date, "now")
    try {
      clock.mockReturnValue(100)
      await renameTimelineEnvironment(dir, "dev", "development")
      clock.mockReturnValue(200)
      await renameTimelineEnvironment(dir, "development", "local")
      await save("list", "dev", 50)
      await save("list", "dev", 150)
      await save("list", "prod", 50)
      expect(await names("list")).toEqual(["prod", "dev", "local"])
    } finally {
      clock.mockRestore()
    }
  })

  it.each(["unreadable", "publish"] as const)(
    "leaves a file it cannot update as it was, and updates the others: %s",
    async (failure) => {
      await save("a", "dev")
      await save("bad", "dev")
      await save("c", "dev")
      const path = join(dir, ".timeline/bad.yml")
      if (failure === "unreadable") await writeFile(path, "entries: [")
      const before = await readFile(path, "utf8")
      const original = replace.replaceFile
      const spy = spyOn(replace, "replaceFile").mockImplementation(
        (from, to, ...rest) =>
          failure === "publish" && to === path
            ? Promise.reject(new Error("disk full"))
            : original(from, to, ...rest),
      )
      try {
        await expect(
          renameTimelineEnvironment(dir, "dev", "development"),
        ).rejects.toThrow("1 history file(s) could not be updated")
      } finally {
        spy.mockRestore()
      }
      expect(await readFile(path, "utf8")).toBe(before)
      expect([await names("a"), await names("c")]).toEqual([
        ["development"],
        ["development"],
      ])
      expect((await readdir(join(dir, ".timeline"))).sort()).toEqual([
        "a.yml",
        "bad.yml",
        "c.yml",
      ])
    },
  )
})
