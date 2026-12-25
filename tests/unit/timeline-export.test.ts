import { describe, expect, it, beforeEach, afterEach } from "bun:test"
import { homedir, tmpdir } from "node:os"
import { basename, join } from "node:path"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import * as yaml from "js-yaml"
import {
  getDownloadsDir,
  exportTimelineEntry,
  saveTimelineEntry,
} from "../../src/filestore/timeline"
import type { TimelineEntry } from "../../src/schema"

describe("getDownloadsDir", () => {
  it("resolves home Downloads directory by default", async () => {
    delete process.env.NOODLE_DOWNLOADS_DIR
    const downloads = await getDownloadsDir()
    expect(downloads).toBe(join(homedir(), "Downloads"))
  })
})

describe("exportTimelineEntry", () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "noodle-downloads-"))
    process.env.NOODLE_DOWNLOADS_DIR = tempDir
  })

  afterEach(async () => {
    delete process.env.NOODLE_DOWNLOADS_DIR
    await rm(tempDir, { recursive: true, force: true })
  })

  it("exports full timeline entry as YAML into Downloads folder", async () => {
    const entry: TimelineEntry = {
      timestamp: 1000,
      id: "req-test-123",
      request: {
        id: "req-test-123",
        name: "Test",
        method: "GET",
        url: "https://example.com",
        headers: {},
        params: [],
      },
      response: {
        status: 200,
        statusText: "OK",
        headers: { "content-type": "application/json" },
        timeMs: 45,
        size: 17,
      },
    }
    entry.response!.body = '{"exported":true}'
    const path = await exportTimelineEntry("", entry)
    expect(basename(path)).toMatch(/^req-test-123-\d{4}-\d\d-\d\d-\d{6}\.yml$/)

    const content = await readFile(path, "utf8")
    const parsed = yaml.load(content) as TimelineEntry
    expect(parsed.id).toBe("req-test-123")
    expect(parsed.request.method).toBe("GET")
    expect(parsed.response?.status).toBe(200)
    expect(parsed.response?.body).toBe('{"exported":true}')
  })

  it("shortens names that are too long for a file system", async () => {
    const id = `folder/${"é".repeat(120)}`
    const path = await exportTimelineEntry("", {
      timestamp: 1000,
      request: {
        id,
        name: "Long",
        method: "GET",
        url: "https://example.com",
        headers: {},
        params: [],
      },
    })
    expect(basename(path)).toStartWith(`${"é".repeat(100)}-`)
  })

  it("holds both saved bodies and never replaces an earlier export", async () => {
    const dir = await mkdtemp(join(tempDir, "collection-"))
    const large = (name: string) => `${name}${"x".repeat(20_000)}`
    const entry = await saveTimelineEntry(dir, "users/list", {
      timestamp: 1000,
      request: {
        id: "users/list",
        name: "List",
        method: "POST",
        url: "https://example.com",
        headers: {},
        params: [],
        body: large("request"),
      },
      response: {
        status: 200,
        statusText: "OK",
        headers: {},
        body: large("response"),
        timeMs: 1,
        size: 20_008,
      },
    })
    expect(entry.request.bodyRef).toBeDefined()
    const first = await exportTimelineEntry(dir, entry)
    const second = await exportTimelineEntry(dir, entry)
    expect(second).not.toBe(first)
    for (const path of [first, second]) {
      const content = await readFile(path, "utf8")
      expect(content).not.toContain("bodyRef")
      const parsed = yaml.load(content) as TimelineEntry
      expect(parsed.request.body).toBe(large("request"))
      expect(parsed.response?.body).toBe(large("response"))
    }
  })
})
