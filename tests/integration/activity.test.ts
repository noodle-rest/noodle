import { afterEach, beforeEach, describe, expect, it } from "bun:test"
import {
  chmod,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  collectionActivity,
  collectionRun,
  previewCollectionRun,
  requestRun,
  type CollectionRunOptions,
} from "../../src/app/services"
import { formatCollectionActivity } from "../../src/app/humanOutput"
import {
  loadRuns,
  loadTimeline,
  moveTimeline,
  pruneTimeline,
  renameTimelineEnvironment,
  saveRuns,
  saveTimelineEntry,
  type ActivityRun,
} from "../../src/filestore"
import { flushRuns, recordRun } from "../../src/folderActivity"
import type { TimelineEntry } from "../../src/schema"

const ci = process.env.CI
let dir: string
let server: ReturnType<typeof Bun.serve>
let respond: (request: Request) => Response | Promise<Response>

beforeEach(async () => {
  // GitHub Actions sets it, which turns the records off.
  delete process.env.CI
  dir = await mkdtemp(join(tmpdir(), "noodle-activity-"))
  respond = () => new Response("private body")
  server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (request) => respond(request),
  })
  await mkdir(join(dir, ".environments"))
  for (const name of ["dev", "prod"])
    await writeFile(join(dir, `.environments/${name}.env`), "N=0\n")
  await settings("")
  await request("users/list", "name: List")
  await request("users/admin/create", "name: Create\nmethod: POST")
  await request("users/delete", "name: Delete\nmethod: DELETE")
  await request("orders/get", "name: Get")
  await request("health", "name: Health")
})
afterEach(async () => {
  if (ci === undefined) delete process.env.CI
  else process.env.CI = ci
  server.stop(true)
  await rm(dir, { recursive: true, force: true })
})

const settings = (extra: string, environment = "environment: dev\n") =>
  writeFile(
    join(dir, "settings.yml"),
    `schema_version: 2\ncookies:\n  enabled: false\n${environment}${extra}`,
  )
async function request(id: string, yaml: string) {
  const path = join(dir, `${id}.yml`)
  await mkdir(join(path, ".."), { recursive: true })
  await writeFile(
    path,
    `${yaml.includes("method:") ? "" : "method: GET\n"}url: http://127.0.0.1:${server.port}/${id}?token=url-secret&n=$N\n${yaml}\n`,
  )
}
const send = (id: string, entry: Partial<TimelineEntry> = {}) =>
  saveTimelineEntry(dir, id, {
    timestamp: Date.now() - 60_000,
    envName: "dev",
    request: {
      id,
      name: id,
      method: "GET",
      url: "https://example.com",
      headers: {},
      params: [],
    },
    response: response(200),
    ...entry,
  })
const response = (status: number, statusText = "", timeMs = 100) => ({
  status,
  statusText,
  headers: {},
  body: "",
  timeMs,
  size: 0,
})
const run = (
  targets: string[] = [],
  options: CollectionRunOptions & { data?: string; environment?: string } = {},
) =>
  collectionRun(
    dir,
    options.environment,
    undefined,
    true,
    undefined,
    false,
    targets,
    [],
    [],
    false,
    undefined,
    0,
    options.data,
    false,
    options,
  )
const record = (fields: Partial<ActivityRun> = {}): ActivityRun => ({
  id: crypto.randomUUID(),
  timestamp: Date.now(),
  source: "cli",
  envName: "dev",
  sent: 1,
  failed: 0,
  ...fields,
})
const ids = (activity: Awaited<ReturnType<typeof collectionActivity>>) =>
  activity.requests.map(({ id }) => id)
/** Path, content, and time of every file, to prove that nothing changed. */
async function snapshot(): Promise<string[]> {
  const names = (await readdir(dir, { recursive: true })).sort()
  return Promise.all(
    names.map(async (name) => {
      const file = await stat(join(dir, name))
      return `${name} ${file.mtimeMs} ${file.isFile() ? await readFile(join(dir, name), "utf8") : ""}`
    }),
  )
}
async function cli(args: string[], env: Record<string, string> = {}) {
  const child = Bun.spawn([process.execPath, "src/app/cli.ts", ...args], {
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, NO_COLOR: "1", ...env },
  })
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  return { stdout, stderr, code }
}

describe("collection activity", () => {
  it.each<[string[], string[]]>([
    [
      [],
      [
        "orders/get",
        "users/admin/create",
        "users/delete",
        "users/list",
        "health",
      ],
    ],
    [["users/"], ["users/admin/create", "users/delete", "users/list"]],
    [
      ["users/admin/", "orders/"],
      ["orders/get", "users/admin/create"],
    ],
    [["health"], ["health"]],
    [
      ["users/", "users/admin/", "users/list", "users/list"],
      ["users/admin/create", "users/delete", "users/list"],
    ],
  ])("selects %p", async (targets, expected) => {
    expect(ids(await collectionActivity(dir, targets))).toEqual(expected)
  })

  it("prints the selected requests, failures, and unsent requests", async () => {
    const hour = 3_600_000
    await send("users/list", { response: response(200, "", 900) })
    await send("users/list", {
      timestamp: Date.now() - hour,
      ok: false,
      tests: {
        evaluated: true,
        logs: [],
        results: [
          {
            name: "has\x1b[2J items",
            passed: false,
            message: "",
            durationMs: 1,
          },
        ],
      },
    })
    await send("users/admin/create", {
      response: undefined,
      timestamp: Date.now() - 2 * hour,
      error: { message: "Cannot reach https://user:pw@host/x?token=a now" },
    })
    await saveRuns(
      dir,
      [["users/admin/create", record({ typicalMs: 4_200, slowestMs: 9_100 })]],
      50,
      0,
    )
    const activity = await collectionActivity(dir, ["users/"])
    expect(formatCollectionActivity(activity)).toBe(
      `
Environment  dev
Sent         2 of 3 requests
Success      50% of 4 results

POST  users/admin/Create  4.2s   max 9.1s   now
GET   users/List          500ms  max 900ms  1m

Recent failures
1h  manual  GET   users/List          Test failed: has items
2h  manual  POST  users/admin/Create  Cannot reach <url> now

Never sent
DEL  users/Delete`.slice(1),
    )
    expect(JSON.stringify(activity)).not.toMatch(/https?:|pw@/)
  })

  it("follows --env, settings.yml, and no environment", async () => {
    await send("health")
    await send("health", { envName: "prod", response: response(500) })
    await send("orders/get", { envName: undefined })
    const counts = async (environment?: string) => {
      const activity = await collectionActivity(dir, [], environment)
      const { completed, succeeded } = activity
      return [activity.environment, completed, succeeded]
    }
    expect(await counts()).toEqual(["dev", 1, 1])
    expect(await counts("prod")).toEqual(["prod", 1, 0])
    await settings("", "")
    expect(await counts()).toEqual([null, 1, 1])
    const activity = await collectionActivity(dir)
    expect(formatCollectionActivity(activity)).toContain("No environment")
    expect(
      formatCollectionActivity({ ...activity, environment: "a\nb" }),
    ).toStartWith("Environment  a b\nSent")
  })

  it("prints no URL from a request name and no control characters in errors", async () => {
    await request("named", 'name: "https://host/users?token=name-secret"')
    await send("named", { response: response(500) })
    const activity = await collectionActivity(dir, ["named"])
    expect(JSON.stringify(activity)).not.toContain("name-secret")
    expect(formatCollectionActivity(activity)).toContain("GET  <url>")
    await settings("", 'environment: "x\\x9b2Jy"\n')
    const { stderr, code } = await cli(["collection", "activity", dir])
    expect(code).toBe(1)
    expect(stderr).toContain("x\\u009b2Jy")
  })

  it("marks an unreadable file on its own request, for sends and runs", async () => {
    await send("health")
    await mkdir(join(dir, ".timeline/users"), { recursive: true })
    await mkdir(join(dir, ".timeline/.runs/orders"), { recursive: true })
    await writeFile(join(dir, ".timeline/users/list.yml"), "[")
    await writeFile(join(dir, ".timeline/users/delete.yml"), "- nonsense\n")
    await writeFile(join(dir, ".timeline/.runs/orders/get.yml"), "text\n")
    const activity = await collectionActivity(dir)
    expect(activity.requests.map(({ id, state }) => [id, state])).toEqual([
      ["orders/get", "unreadable"],
      ["users/admin/create", "never-sent"],
      ["users/delete", "unreadable"],
      ["users/list", "unreadable"],
      ["health", "sent"],
    ])
    expect(formatCollectionActivity(activity)).toMatch(
      /GET +users\/List +unreadable/,
    )
  })

  it("changes no files, also not in a collection that needs a migration", async () => {
    await writeFile(
      join(dir, "settings.yml"),
      "cookies:\n  enabled: false\nenvironment: dev\n",
    )
    await writeFile(
      join(dir, "users/folder.yml"),
      "auth:\n  type: bearer\n  token: secret\n",
    )
    const before = await snapshot()
    await collectionActivity(dir)
    expect(await snapshot()).toEqual(before)
    await send("health", { response: response(500) })
    await saveRuns(dir, [["health", record()]], 50, 0)
    const saved = await snapshot()
    await collectionActivity(dir, ["health"], "prod")
    expect(await snapshot()).toEqual(saved)
    // A run does migrate it, so the check above means something.
    await run(["health"])
    expect(await readFile(join(dir, "settings.yml"), "utf8")).toContain(
      "schema_version: 2",
    )
  })

  it("exits 0 with failures or no history and rejects bad input", async () => {
    await send("health", { response: response(500, "Broken") })
    const activity = (...args: string[]) =>
      cli(["collection", "activity", dir, ...args])
    const [failures, json, empty, target, folder, environment, root, broken] =
      await Promise.all([
        activity(),
        activity("health", "--json"),
        activity("users/", "--json"),
        activity("nope/", "health"),
        activity("users"),
        activity("--env", "nope", "--json"),
        cli(["collection", "activity", join(dir, "missing")]),
        (async () => {
          const copy = join(dir, ".copy")
          await mkdir(copy)
          await writeFile(join(copy, "a.yml"), "body: [private body\n")
          return cli(["collection", "activity", copy, "--json"])
        })(),
      ])
    expect(failures).toMatchObject({ code: 0, stderr: "" })
    expect(failures.stdout).toContain("500 Broken")
    expect(json.code).toBe(0)
    expect(JSON.parse(json.stdout)).toMatchObject({
      status: "success",
      errors: [],
      data: {
        environment: "dev",
        sentRequests: 1,
        completed: 1,
        succeeded: 0,
        requests: [{ id: "health", state: "sent" }],
        failures: [
          { requestId: "health", source: "manual", reason: "500 Broken" },
        ],
      },
    })
    expect(empty.code).toBe(0)
    expect(JSON.parse(empty.stdout).data).toMatchObject({
      sentRequests: 0,
      failures: [],
    })
    expect(target).toMatchObject({ code: 1, stdout: "" })
    expect(target.stderr).toContain('collection target not found: "nope/"')
    expect(folder.stderr).toContain('folder target must end in "/"')
    expect(environment.code).toBe(1)
    expect(JSON.parse(environment.stdout)).toEqual({
      status: "error",
      data: null,
      errors: ['environment not found: "nope"'],
    })
    expect(root.code).toBe(1)
    expect(broken.code).toBe(1)
    expect(broken.stdout).toContain("Invalid collection files")
    expect(broken.stdout).not.toContain("private body")
  })
})

describe("records of runs", () => {
  it("saves all data rows of a run as one record without its content", async () => {
    await writeFile(join(dir, "rows.json"), '[{"N":1},{"N":2},{"N":3},{"N":4}]')
    respond = (request) =>
      Number(new URL(request.url).searchParams.get("n")) % 2
        ? new Response("private body", { headers: { "x-private": "header" } })
        : new Response("", { status: 500, statusText: "Broken" })
    await run(["health"], { data: join(dir, "rows.json"), source: "runner" })
    const runs = await loadRuns(dir, "health")
    expect(runs).toEqual([
      {
        id: expect.any(String),
        timestamp: expect.any(Number),
        source: "runner",
        envName: "dev",
        sent: 4,
        failed: 2,
        typicalMs: expect.any(Number),
        slowestMs: expect.any(Number),
        reason: expect.stringMatching(/^500 /),
      },
    ])
    expect(runs[0]!.slowestMs!).toBeGreaterThanOrEqual(runs[0]!.typicalMs!)
    const saved = await readFile(
      join(dir, ".timeline/.runs/health.yml"),
      "utf8",
    )
    expect(saved).not.toMatch(/http|private|url-secret|x-private/)
    expect(await loadTimeline(dir, "health")).toEqual([])
    expect(await collectionActivity(dir, ["health"])).toMatchObject({
      completed: 1,
      succeeded: 0,
      failures: [
        {
          source: "runner",
          reason: expect.stringMatching(/^2 of 4 failed: 500 /),
        },
      ],
    })
  })

  it("covers collection run and request run", async () => {
    await run(["users/list"], { environment: "prod" })
    await requestRun("users/list", dir, undefined, undefined, true)
    expect(await loadRuns(dir, "users/list")).toMatchObject([
      { source: "cli", envName: "dev", sent: 1, failed: 0 },
      { source: "cli", envName: "prod", sent: 1, failed: 0 },
    ])
  })

  it("counts a response that could not be saved to its file as failed", async () => {
    const output = join(dir, "out.bin")
    respond = async () => {
      // Another process takes the name while the request runs.
      await writeFile(output, "taken")
      return new Response("ok")
    }
    const { code } = await cli([
      "request",
      "run",
      "health",
      "--collection",
      dir,
      "--noproxy",
      "--output",
      output,
    ])
    expect(code).toBe(1)
    expect(await loadRuns(dir, "health")).toMatchObject([
      { sent: 1, failed: 1, reason: "Response could not be saved" },
    ])
  })

  it("redacts the reason and removes URLs from it", async () => {
    await writeFile(
      join(dir, ".environments/dev.env"),
      "N=0\n# @secret NOODLE_ACTIVITY_SECRET\nNOODLE_ACTIVITY_SECRET=\n",
    )
    process.env.NOODLE_ACTIVITY_SECRET = "activity-secret"
    try {
      await request(
        "health",
        `name: Health\nscripts:\n  post: throw new Error("activity-secret at https://host/x or https:host?a=b " + "y".repeat(5000))`,
      )
      await run(["health"])
      const [{ reason }] = (await loadRuns(dir, "health")) as [ActivityRun]
      expect(reason).toStartWith(
        "Post script failed: [REDACTED] at <url> or <url> yyyy",
      )
      expect(reason!.length).toBe(500)
    } finally {
      delete process.env.NOODLE_ACTIVITY_SECRET
    }
  })

  it("redacts a value that only a later request shows to be secret", async () => {
    respond = () => Response.json({ token: "late-token-value" })
    await request(
      "first",
      `name: First
capture:
  token:
    value: body.token
scripts:
  post: throw new Error("unexpected " + noodle.response.text())`,
    )
    await request(
      "second",
      "name: Second\nauth:\n  type: bearer\n  token: $token",
    )
    await run(["first", "second"])
    const [{ reason }] = (await loadRuns(dir, "first")) as [ActivityRun]
    expect(reason).toStartWith("Post script failed: unexpected")
    expect(reason).not.toContain("late-token-value")
  })

  it("records the hooks of a run with their own request", async () => {
    await settings("hooks:\n  setup: health\n  teardown: orders/get\n")
    await run(["users/list"])
    for (const id of ["health", "users/list", "orders/get"])
      expect(await loadRuns(dir, id)).toHaveLength(1)
    expect(await loadRuns(dir, "users/delete")).toEqual([])
  })

  it("saves what a cancelled run finished", async () => {
    const controller = new AbortController()
    respond = async (request) => {
      if (request.url.includes("/users/delete")) {
        controller.abort()
        await new Promise(() => {})
      }
      return new Response("ok")
    }
    const result = await run(["users/"], { signal: controller.signal })
    expect(result.cancelled).toBe(true)
    expect(await loadRuns(dir, "users/admin/create")).toHaveLength(1)
    expect(await loadRuns(dir, "users/delete")).toEqual([])
    expect(await loadRuns(dir, "users/list")).toEqual([])
  })

  it("saves a running run once when the app quits", async () => {
    const recorder = recordRun(dir, "runner")!
    const { request } = await send("health")
    recorder.add({ timestamp: 1, request, response: response(200) }, [])
    await flushRuns()
    await recorder.save()
    expect(await loadRuns(dir, "health")).toHaveLength(1)
  })

  it.each<[string, () => Promise<unknown>]>([
    [
      "in CI",
      async () => {
        process.env.CI = "true"
        await run()
        await requestRun("health", dir, undefined, undefined, true)
      },
    ],
    [
      "with a limit of 0",
      async () => {
        await settings("timeline_max_entries: 0\n")
        await run()
        await requestRun("health", dir, undefined, undefined, true)
      },
    ],
    [
      "when authorization failed before the request",
      async () => {
        await request(
          "health",
          "name: Health\nauth:\n  type: oauth2\n  grant_type: authorization_code\n  authorization_url: http://127.0.0.1:1/a\n  access_token_url: http://127.0.0.1:1/t\n  client_id: id",
        )
        const result = await run(["health"])
        expect(result.results[0]!.failureCategories).toEqual(["transport"])
      },
    ],
    ["in a dry run", () => previewCollectionRun(dir, {})],
    ["without a valid target", () => run(["nope"])],
    [
      "when it was cancelled before the first request",
      () => run([], { signal: AbortSignal.abort() }),
    ],
    [
      "when nothing was sent",
      async () => {
        await request(
          "health",
          "name: Health\nscripts:\n  pre: throw new Error('stop')",
        )
        await run(["health"])
        await requestRun("health", dir, undefined, undefined, true)
      },
    ],
  ])("saves nothing %s", async (_, action) => {
    await action()
    expect(await readdir(dir)).not.toContain(".timeline")
  })

  it("records a request that got no response", async () => {
    server.stop(true)
    await run(["health"])
    expect(await loadRuns(dir, "health")).toMatchObject([
      { sent: 1, failed: 1, reason: expect.not.stringMatching(/https?:/) },
    ])
  })

  it("keeps runs and manual sends under separate limits", async () => {
    await settings("timeline_max_entries: 2\n")
    for (let i = 0; i < 2; i++) await send("health")
    for (let i = 0; i < 3; i++) await run(["health"])
    expect(await loadTimeline(dir, "health")).toHaveLength(2)
    expect(await loadRuns(dir, "health")).toHaveLength(2)
    expect(await collectionActivity(dir, ["health"])).toMatchObject({
      completed: 4,
      limited: true,
    })
    await pruneTimeline(dir, 1)
    expect(await loadTimeline(dir, "health")).toHaveLength(1)
    expect(await loadRuns(dir, "health")).toHaveLength(1)
    await pruneTimeline(dir, 0)
    expect(await readdir(join(dir, ".timeline"))).toEqual([])
  })

  it("keeps the newest runs when an older one is saved later", async () => {
    await saveRuns(dir, [["health", record({ id: "new", timestamp: 2 })]], 2, 0)
    await saveRuns(dir, [["health", record({ id: "old", timestamp: 1 })]], 2, 0)
    expect((await loadRuns(dir, "health")).map(({ id }) => id)).toEqual([
      "new",
      "old",
    ])
    await saveRuns(
      dir,
      [["health", record({ id: "older", timestamp: 0 })]],
      1,
      0,
    )
    expect((await loadRuns(dir, "health")).map(({ id }) => id)).toEqual(["new"])
  })

  it("starts a damaged run file over", async () => {
    const path = join(dir, ".timeline/.runs/health.yml")
    await mkdir(join(path, ".."), { recursive: true })
    await writeFile(path, "- null\n- id: a\n  timestamp: 1\n")
    expect((await collectionActivity(dir, ["health"])).requests).toMatchObject([
      { state: "unreadable" },
    ])
    await run(["health"])
    expect(await loadRuns(dir, "health")).toHaveLength(1)
  })

  it("moves the first run of a request that is renamed while it is saved", async () => {
    await Promise.all([
      saveRuns(dir, [["health", record({ id: "first" })]], 50, Date.now()),
      moveTimeline(dir, "health", "renamed"),
    ])
    expect(await loadRuns(dir, "health")).toEqual([])
    expect(await loadRuns(dir, "renamed")).toMatchObject([{ id: "first" }])
  })

  it("leaves the lock of a running writer when it clears the history", async () => {
    await send("health")
    await mkdir(join(dir, ".timeline/.runs.lock"))
    await pruneTimeline(dir, 0)
    expect(await readdir(join(dir, ".timeline"))).toEqual([".runs.lock"])
  })

  it("follows request and environment renames", async () => {
    await saveRuns(dir, [["health", record({ id: "a" })]], 50, 0)
    await saveRuns(dir, [["orders/get", record({ id: "left behind" })]], 50, 0)
    const started = Date.now()
    await moveTimeline(dir, "health", "orders/get")
    await renameTimelineEnvironment(dir, "dev", "development")
    // A run that started before the renames.
    await saveRuns(dir, [["health", record({ id: "b" })]], 50, started)
    expect(await loadRuns(dir, "health")).toEqual([])
    expect(await loadRuns(dir, "orders/get")).toMatchObject([
      { id: "b", envName: "development" },
      { id: "a", envName: "development" },
    ])
    expect(await readdir(join(dir, ".timeline"))).toEqual([".runs"])
  })

  it("does not wait for an abandoned lock once per file", async () => {
    for (const id of ["health", "orders/get", "users/list"])
      await saveRuns(dir, [[id, record()]], 50, 0)
    await mkdir(join(dir, ".timeline/.runs.lock"))
    const started = performance.now()
    await expect(
      renameTimelineEnvironment(dir, "dev", "development"),
    ).rejects.toThrow("Storage is busy")
    expect(performance.now() - started).toBeLessThan(4000)
  })

  it("loses no record when several processes write at once", async () => {
    const processes = 4
    // Every process waits here, so all of them save at the same time.
    let waiting = 0
    const all = Promise.withResolvers<void>()
    respond = async () => {
      if (++waiting === processes) all.resolve()
      await all.promise
      return new Response("ok")
    }
    const results = await Promise.all(
      Array.from({ length: processes }, () =>
        cli(["request", "run", "health", "--collection", dir, "--noproxy"]),
      ),
    )
    expect(results.map(({ code }) => code)).toEqual(Array(processes).fill(0))
    const runs = await loadRuns(dir, "health")
    expect(new Set(runs.map(({ id }) => id)).size).toBe(processes)
    expect(await readdir(join(dir, ".timeline"))).toEqual([".runs"])
  })

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "returns and prints the same when the history cannot be saved",
    async () => {
      const copy = join(dir, ".copy")
      await mkdir(copy)
      for (const name of [".environments", "settings.yml", "health.yml"])
        await cp(join(dir, name), join(copy, name), { recursive: true })
      await mkdir(join(copy, ".timeline"), { mode: 0o500 })
      const output = async (path: string) => {
        const { stdout, stderr, code } = await cli([
          "collection",
          "run",
          path,
          "health",
          "--noproxy",
        ])
        return [stdout.replace(/[\d.]+ms/g, "ms"), stderr, code]
      }
      try {
        expect(await output(copy)).toEqual(await output(dir))
        expect(await readdir(join(copy, ".timeline"))).toEqual([])
        expect(await loadRuns(dir, "health")).toHaveLength(1)
      } finally {
        await chmod(join(copy, ".timeline"), 0o700)
      }
    },
  )
})
