import { afterEach, beforeEach, describe, expect, it } from "bun:test"
import { existsSync } from "node:fs"
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve, sep } from "node:path"
import type {
  RunEvent,
  RunStep,
  ServeEvent,
  ServeMethods,
} from "../../src/app/serve"
import type { CollectionTreeItem } from "../../src/app/services"
import type { Request } from "../../src/schema"

let home: string
let dir: string
let http: ReturnType<typeof Bun.serve>
let child: Bun.Subprocess<"pipe", "pipe", "inherit">
let entered: PromiseWithResolvers<void>
let progressed: PromiseWithResolvers<void>
let onReport: (report: ServeEvent) => void
let onStep: (step: RunStep) => void
let streamed: ReadableStreamDefaultController<Uint8Array>
let nextId: number
let waiting: Map<number, PromiseWithResolvers<unknown>>

function call<K extends keyof ServeMethods>(
  method: K,
  params?: Parameters<ServeMethods[K]>[0],
  id = ++nextId,
): ReturnType<ServeMethods[K]> {
  const answer = Promise.withResolvers<unknown>()
  waiting.set(id, answer)
  child.stdin.write(`${JSON.stringify({ id, method, params })}\n`)
  child.stdin.flush()
  return answer.promise as ReturnType<ServeMethods[K]>
}

async function readAnswers(stdout: ReadableStream<Uint8Array>) {
  let pending = ""
  const decoder = new TextDecoder()
  for await (const chunk of stdout) {
    const lines = (pending + decoder.decode(chunk, { stream: true })).split(
      "\n",
    )
    pending = lines.pop()!
    for (const line of lines) {
      const message = JSON.parse(line)
      const { id, event, result, error } = message
      if (event) {
        if ("step" in message) {
          onStep((message as RunEvent).step)
          continue
        }
        progressed.resolve()
        onReport(message)
        continue
      }
      if (error)
        waiting
          .get(id)!
          .reject(Object.assign(new Error(error.message), { code: error.code }))
      else waiting.get(id)!.resolve(result)
    }
  }
}

const requestFile = (id: string) => join(dir, `${id}.yml`)

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), "noodle-serve-home-"))
  dir = join(home, "collection")
  await mkdir(join(dir, "users"), { recursive: true })
  await mkdir(join(dir, ".environments"))
  entered = Promise.withResolvers()
  progressed = Promise.withResolvers()
  onReport = () => {}
  onStep = () => {}
  http = Bun.serve({
    port: 0,
    hostname: "127.0.0.1",
    async fetch(request) {
      const { pathname } = new URL(request.url)
      if (pathname === "/slow") {
        entered.resolve()
        await new Promise((resolve) =>
          request.signal.addEventListener("abort", resolve),
        )
      }
      if (pathname === "/image")
        return new Response(new Uint8Array([137, 80, 0, 1]), {
          headers: { "content-type": "image/png" },
        })
      if (pathname === "/pdf")
        return new Response("%PDF-1.7", {
          headers: { "content-type": "application/octet-stream" },
        })
      if (pathname === "/svg")
        return new Response("<svg/>", {
          headers: { "content-type": "image/svg+xml" },
        })
      if (pathname === "/events")
        return new Response(
          new ReadableStream<Uint8Array>({
            start: (controller) => void (streamed = controller),
          }),
          { headers: { "content-type": "text/event-stream" } },
        )
      if (pathname === "/slow-image") {
        const image = new ReadableStream({
          async pull(controller) {
            controller.enqueue(new Uint8Array([137, 80]))
            // The client has the first bytes once it reports them.
            await new Promise((done) =>
              request.signal.addEventListener("abort", done),
            )
          },
        })
        return new Response(image, { headers: { "content-type": "image/png" } })
      }
      return Response.json({
        path: pathname,
        body: await request.text(),
        token: request.headers.get("authorization"),
      })
    },
  })
  await writeFile(
    join(dir, "settings.yml"),
    "schema_version: 2\nenvironment: local\ncookies:\n  enabled: false\nhooks:\n  setup: users/get\n",
  )
  await writeFile(
    join(dir, ".environments", "local.env"),
    `base_url=http://127.0.0.1:${http.port}\n`,
  )
  await writeFile(
    requestFile("users/get"),
    "name: Get user\nmethod: GET\nurl: $base_url/user\nauth:\n  type: bearer\n  token: serve-secret-token\n",
  )
  await writeFile(
    requestFile("ping"),
    "name: Ping\nmethod: GET\nurl: $base_url/ping\n",
  )
  nextId = 0
  waiting = new Map()
  child = Bun.spawn([process.execPath, "src/app/cli.ts", "serve"], {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "inherit",
    env: { ...process.env, HOME: home, USERPROFILE: home, NO_COLOR: "1" },
  })
  void readAnswers(child.stdout)
})

afterEach(async () => {
  child.stdin.end()
  expect(await child.exited).toBe(0)
  http.stop(true)
  await rm(home, { recursive: true, force: true })
})

describe("noodle serve", () => {
  it("opens a collection and remembers the last request", async () => {
    await call("remember", {
      dir,
      lastRequest: "ping",
      expandedFolders: ["users"],
    })
    expect(await call("open", { dir })).toMatchObject({
      tree: [
        { type: "folder", path: "users", children: [{ id: "users/get" }] },
        { type: "request", id: "ping" },
      ],
      environments: [{ name: "local" }],
      environment: "local",
      lastRequest: "ping",
      expandedFolders: ["users"],
    })
  })

  it("tells which folders and collection have an auth, but never its values", async () => {
    await mkdir(join(dir, "team/open"), { recursive: true })
    await writeFile(
      join(dir, "team/folder.yml"),
      "meta:\n  name: Team\nauth:\n  type: bearer\n  token: private-token\n",
    )
    await writeFile(
      join(dir, "team/open/folder.yml"),
      "meta:\n  name: Open\nauth:\n  type: none\n",
    )
    await mkdir(join(dir, "__proto__"))
    await writeFile(
      join(dir, "__proto__/folder.yml"),
      "meta:\n  name: Odd\nauth:\n  type: none\n",
    )
    const before = JSON.parse(JSON.stringify(await call("open", { dir })))
    expect(Object.keys(before.auths).sort()).toEqual([
      "__proto__",
      "team",
      "team/open",
    ])
    expect(before.auths).toMatchObject({
      team: { type: "bearer", name: "Team" },
      "team/open": { type: "none", name: "Open" },
    })
    expect(JSON.stringify(before)).not.toContain("private-token")
    await call("changeCollection", {
      dir,
      change: { auth: { type: "basic", user: "ada", pass: "x" } },
    })
    expect((await call("open", { dir })).auths[""]).toEqual({
      type: "basic",
      name: "",
    })
  })

  it("remembers the tabs of a request and keeps those of the others", async () => {
    const ping = { requestTab: "assertions", responseTab: "timeline" } as const
    const get = { requestTab: "body", responseTab: "body" } as const
    await call("remember", { dir, tabs: { ping } })
    await call("remember", { dir, tabs: { "users/get": get } })
    expect((await call("open", { dir })).tabs).toEqual({
      ping,
      "users/get": get,
    })
    // The first tabs are not stored.
    await call("remember", {
      dir,
      tabs: { ping: { requestTab: "headers", responseTab: "body" } },
    })
    expect((await call("open", { dir })).tabs).toEqual({ "users/get": get })
  })

  it("lists the names of variables and no values", async () => {
    const environments = join(dir, ".environments")
    await writeFile(
      join(environments, "staging.env"),
      "url=hidden\n#old=1\n# @secret token\ntoken=\n# @secret unused\n#unused=\n",
    )
    await writeFile(join(environments, "broken.env"), "no value\n")
    const opened = await call("open", { dir })
    expect(
      opened.environments.toSorted((a: { name: string }, b: { name: string }) =>
        a.name.localeCompare(b.name),
      ),
    ).toEqual([
      { name: "broken", variables: undefined },
      { name: "local", variables: ["base_url"] },
      { name: "staging", variables: ["url", "token"] },
    ])
  })

  it("explains why a JSON body is not valid without showing values", async () => {
    await writeFile(
      join(dir, ".environments", "staging.env"),
      "count=7\nlabel=hidden\n# @secret token\ntoken=\n",
    )
    const problem = (body: string, environment?: string) =>
      call("bodyProblem", { dir, environment, body })
    expect(
      await problem(
        '{"a": $count, "b": "$label", "c": $token, "d": $random.uuid}',
        "staging",
      ),
    ).toBeNull()
    expect(await problem("", "staging")).toBeNull()
    expect(await problem('{"a": 1,}', "staging")).toContain("line 1, column")
    const unquoted = await problem('{"a": $label}', "staging")
    expect(unquoted).toContain("in value of $label")
    expect(unquoted).not.toContain("hidden")
    expect(await problem('{"a": $count}')).toContain(
      'unresolved variable "count"',
    )
  })

  it("checks, completes, and formats a script without running it", async () => {
    await mkdir(join(dir, "scripts"))
    await writeFile(join(dir, "scripts", "good.js"), "noodle.run.set('a', 1)")
    await writeFile(join(dir, "scripts", "notes.txt"), "")
    await writeFile(join(home, "outside.js"), "")
    const problem = (source: string) =>
      call("scriptProblem", { dir, id: "users/list", phase: "pre", source })
    expect(await problem("noodle.run.set('a', 1)")).toBeNull()
    expect(await problem("const = 1")).toStartWith("Line 1: SyntaxError")
    expect(await problem("\nnoodle.nothing()")).toStartWith("Line 2: ")
    // Only a script after the request has the response.
    expect(await problem("noodle.response.status")).toContain("response")
    expect(await problem("./scripts/good.js")).toBeNull()
    expect(await problem("./scripts/good")).toContain(".js file")
    for (const path of ["./scripts/none.js", "./../outside.js"])
      await expect(problem(path)).rejects.toThrow("invalid, missing")

    const complete = async (source: string, cursor = source.length) =>
      (
        await call("scriptCompletions", {
          source,
          phase: "pre",
          cursor,
          context: { environmentKeys: ["token"], requestIds: ["users/list"] },
          explicit: false,
        })
      ).map(({ label }) => label)
    expect(await complete("noodle.requ")).toContain("request")
    expect(await complete('noodle.env.get("")', 16)).toContain("token")
    expect(await complete('noodle.runRequest("")', 19)).toContain("users/list")

    expect(
      await call("scriptCompletionDetails", {
        source: "JSON.",
        phase: "pre",
        cursor: 5,
        key: "parse",
      }),
    ).toMatchObject({ description: expect.stringContaining("JSON") })

    const help = (source: string) =>
      call("scriptCall", { source, phase: "pre", cursor: source.length - 1 })
    expect(await help("noodle.env.get()")).toMatchObject({
      params: [{ name: "name" }],
    })
    expect(await help("noodle.env")).toBeNull()

    const format = (source: string) =>
      call("formatScript", { source, phase: "pre" })
    expect(await format("const a=1")).not.toBeEmpty()
    expect(await format("const =")).toBeNull()
    expect(await call("formatYaml", { source: "a:   1" })).not.toBeEmpty()
    expect(await call("formatYaml", { source: "a: [" })).toBeNull()

    const paths = async (value: string) =>
      (await call("paths", { value, dir })).map((item) => item.value)
    expect(await paths("./scri")).toEqual(["./scripts/"])
    expect(await paths("./scripts/")).toEqual(["./scripts/good.js"])
    expect(await paths("./../")).toEqual([])

    const short = (path: string) => call("shortPath", { path, dir })
    expect(await short(join(dir, "scripts", "good.js"))).toBe(
      "./scripts/good.js",
    )
    await writeFile(join(home, "outside.js"), "")
    await writeFile(join(dir, "scripts", "module.mjs"), "")
    for (const path of [
      join(home, "outside.js"),
      join(dir, "scripts", "module.mjs"),
    ])
      await expect(short(path)).rejects.toThrow("Choose a .js file")
  }, 20_000)

  it("generates client code from a draft without showing secrets", async () => {
    await writeFile(
      join(dir, ".environments", "staging.env"),
      "host=api.test\n# @secret token\ntoken=\n",
    )
    await writeFile(
      join(dir, "users", "folder.yml"),
      "headers:\n  X-Team: core\n",
    )
    const languages = await call("codeLanguages")
    expect(languages[0]).toMatchObject({
      key: "shell",
      defaultClientId: "curl",
    })
    const { request } = await call("get", { dir, id: "users/get" })
    const draft: Request = {
      ...request,
      url: "https://$host/draft",
      auth: { type: "bearer", token: "$token" },
    }
    const generate = (change: object = {}) =>
      call("generateCode", {
        dir,
        request: draft,
        language: "shell",
        library: "curl",
        ...change,
      })
    const plain = await generate()
    expect(plain).toContain("https://$host/draft")
    expect(plain).toContain("X-Team: core")
    const filled = await generate({ fill: true, environment: "staging" })
    expect(filled).toContain("https://api.test/draft")
    expect(filled).toContain("Bearer $token")
    // The body needs no environment.
    const timed = {
      request: { ...draft, bodyType: "xml", body: "<a>$time.iso(0)</a>" },
    }
    expect(await generate(timed)).toContain("<a>$time.iso(0)</a>")
    const generated = await generate({ ...timed, fill: true })
    expect(generated).toContain("<a>1970-01-01T00:00:00.000Z</a>")
    expect(generated).toContain("https://$host/draft")
    expect(
      await generate({ language: "python", library: "requests" }),
    ).toContain("import requests")
    await expect(generate({ library: "nope" })).rejects.toThrow("Unknown code")
    const auth = { type: "ntlm", username: "", password: "" }
    await expect(generate({ request: { ...draft, auth } })).rejects.toThrow(
      /^NTLM requests are not supported/,
    )
  })

  it("opens no other address than its own links", async () => {
    for (const name of ["https://example.com", "constructor"])
      await expect(call("openLink", { name: name as "Docs" })).rejects.toThrow(
        "Unknown link",
      )
  })

  it("opens no other folder than a collection in the editor", async () => {
    await expect(call("openInEditor", { dir: home })).rejects.toThrow()
    for (const path of ["..", "missing", "/tmp", "a/../../b"])
      await expect(call("openInEditor", { dir, path })).rejects.toThrow()
    await symlink(home, join(dir, "link"), "junction")
    await expect(call("openInEditor", { dir, path: "link" })).rejects.toThrow(
      "link is outside of the collection",
    )
  })

  it("sends the changed keys of keybinds.yml", async () => {
    const config = join(home, ".config", "noodle")
    expect(await call("settings")).toMatchObject({ keybinds: {} })
    await mkdir(config, { recursive: true })
    const save = (text: string) => writeFile(join(config, "keybinds.yml"), text)
    await save("layout_toggle: f6\nrequest_save: ctrl+s\nrequest_send: f9\n")
    expect((await call("settings")).keybinds).toEqual({ layout_toggle: "f6" })
    await save("")
    expect(await call("settings")).toMatchObject({ keybinds: {} })
    await save("nope: f6\n")
    expect(await call("settings")).toMatchObject({
      keybinds: {},
      keybindError: "keybinds.yml: Unknown keybinding: nope",
    })
  })

  it("completes paths below the home folder", async () => {
    await mkdir(join(home, "uploads"))
    await writeFile(join(home, "uploads", "photo.png"), "")
    expect(await call("paths", { value: "@/upl" })).toEqual([
      { name: "uploads", type: "directory", value: "@/uploads/" },
    ])
    expect(await call("paths", { value: "@/uploads/PHO" })).toEqual([
      { name: "photo.png", type: "file", value: "@/uploads/photo.png" },
    ])
    expect(await call("paths", { value: "@/../" })).toEqual([])

    const photo = join(home, "uploads", "photo.png")
    expect(await call("paths", { value: photo.slice(0, -5) })).toEqual([
      { name: "photo.png", type: "file", value: photo.replaceAll(sep, "/") },
    ])
    expect(await call("shortPath", { path: photo })).toBe("@/uploads/photo.png")
    // Not a variable, which would send another file.
    const cost = join(home, "uploads", "cost-$ENV.pdf")
    await writeFile(cost, "")
    expect(await call("shortPath", { path: cost })).toBe(
      "@/uploads/cost-$$ENV.pdf",
    )
    expect(await call("paths", { value: "@/uploads/cost-$$E" })).toMatchObject([
      { name: "cost-$ENV.pdf", value: "@/uploads/cost-$$ENV.pdf" },
    ])
    expect(await call("shortPath", { path: resolve("/other/a.png") })).toBe(
      resolve("/other/a.png"),
    )
  })

  it("shares the theme, layout, and environment with the TUI", async () => {
    const config = join(home, ".config", "noodle", "config.yml")
    await mkdir(join(home, ".config", "noodle"), { recursive: true })
    await writeFile(
      config,
      `confirm_undo_all: false\ncollections:\n  - ${JSON.stringify(dir)}\n`,
    )
    await call("configure", { theme: "nord" })
    await call("configure", { layout: "side-by-side" })
    expect(await call("settings")).toMatchObject({
      theme: "nord",
      layout: "side-by-side",
      collections: [{ path: dir, name: "collection" }],
    })
    expect(await readFile(config, "utf8")).toContain("confirm_undo_all: false")

    for (const broken of ["collections: [", ""]) {
      await writeFile(config, broken)
      await expect(call("configure", { theme: "dracula" })).rejects.toThrow()
      expect(await readFile(config, "utf8")).toBe(broken)
    }

    await call("setEnvironment", { dir })
    expect((await call("open", { dir })).environment).toBeUndefined()
    await call("setEnvironment", { dir, environment: "local" })
    expect((await call("open", { dir })).environment).toBe("local")
    await expect(
      call("setEnvironment", { dir, environment: "missing" }),
    ).rejects.toThrow()
    const settings = await readFile(requestFile("settings"), "utf8")
    expect(settings).toContain("environment: local")
    expect(settings).toContain("setup: users/get")
  })

  it("saves a draft and refuses to overwrite a change on disk", async () => {
    const { request, version } = await call("get", { dir, id: "ping" })
    const saved = await call("save", {
      dir,
      version,
      request: { ...request, method: "POST", bodyType: "json", body: "{}" },
    })
    expect(saved.request).toMatchObject({ method: "POST", body: "{}" })

    await writeFile(requestFile("ping"), "name: Other\nmethod: GET\nurl: /x\n")
    const stale = { dir, version: saved.version, request: saved.request }
    await expect(call("save", stale)).rejects.toMatchObject({
      code: "conflict",
    })
    expect((await call("get", { dir, id: "ping" })).request.name).toBe("Other")

    await call("save", { dir, request: saved.request })
    expect((await call("get", { dir, id: "ping" })).request.name).toBe("Ping")
  })

  it("saves typed YAML as it is, but only when it is valid", async () => {
    const { request, version } = await call("get", { dir, id: "ping" })
    const text = "# mine\nurl: /typed # here\nmethod: PUT\nname: Ping\n"
    const saved = await call("save", { dir, version, request, text })
    expect(saved.request).toMatchObject({ method: "PUT", url: "/typed" })
    expect(saved.text).toBe(text)
    expect(await readFile(requestFile("ping"), "utf8")).toBe(text)
    await expect(
      call("save", { dir, version, request, text: `${text}# old\n` }),
    ).rejects.toMatchObject({ code: "conflict" })
    await expect(
      call("save", { dir, request, text: "name: Ping\nmethod: GOT\nurl: a\n" }),
    ).rejects.toThrow("invalid method")
    expect(await readFile(requestFile("ping"), "utf8")).toBe(text)

    const file = requestFile("users/folder")
    const { folder } = await call("folder", { dir, path: "users" })
    const save = (text: string) => call("saveFolder", { dir, folder, text })
    const typed = "# team\nmeta: { name: People }\n"
    expect(await save(typed)).toMatchObject({
      text: typed,
      folder: { name: "People" },
    })
    await expect(save("met: 1\n")).rejects.toThrow('unknown field "met"')
    await expect(save('meta: { name: " " }\n')).rejects.toThrow("Enter a name")
    expect(await readFile(file, "utf8")).toBe(typed)
  })

  it("lets only one of two changes to the same version win", async () => {
    const { request } = await call("get", { dir, id: "ping" })
    for (const other of ["save", "rename"]) {
      const { version } = await call("save", { dir, request })
      const save = (url: string) =>
        call("save", { dir, version, request: { ...request, url } })
      const results = await Promise.allSettled([
        save("/a"),
        other === "save"
          ? save("/b")
          : call("rename", { dir, id: "ping", name: "Pong", version }),
      ])
      const failed = results.filter(({ status }) => status === "rejected")
      expect(failed).toHaveLength(1)
      expect(failed[0]).toMatchObject({ reason: { code: "conflict" } })
    }
  })

  it("rejects invalid drafts and paths outside the collection", async () => {
    const { request, version } = await call("get", { dir, id: "ping" })
    const before = await readFile(requestFile("ping"), "utf8")
    const save = (change: object) =>
      call("save", {
        dir,
        version,
        request: { ...request, ...change } as Request,
      })
    await expect(save({ auth: { type: "bogus" } })).rejects.toThrow()
    await expect(save({ id: "../outside" })).rejects.toThrow(
      "invalid request id",
    )
    for (const method of ["get", "timeline", "remove"] as const)
      await expect(call(method, { dir, id: "../outside" })).rejects.toThrow(
        "invalid request id",
      )
    await expect(call("get", { dir: home, id: "ping" })).rejects.toThrow(
      "not a collection root",
    )
    await expect(call("constructor" as "settings")).rejects.toThrow(
      "Unknown method",
    )
    expect(await readFile(requestFile("ping"), "utf8")).toBe(before)
  })

  it("marks checks that passed, failed, or never ran", async () => {
    const { request } = await call("get", { dir, id: "ping" })
    const mark = async (url: string, value: number) =>
      (
        await call("send", {
          dir,
          environment: "local",
          request: {
            ...request,
            url,
            assertions: [{ expression: "status", operator: "equals", value }],
          },
        })
      ).executionStatus
    expect(await mark("$base_url/ping", 200)).toBe("success")
    expect(await mark("$base_url/ping", 201)).toBe("error")
    expect(await mark("http://127.0.0.1:1/", 200)).toBe("warning")
    const plain = await call("send", { dir, environment: "local", request })
    expect(plain.executionStatus).toBeNull()
  })

  it("sends an unsaved draft and records redacted history", async () => {
    const { request } = await call("get", { dir, id: "users/get" })
    const result = await call("send", {
      dir,
      environment: "local",
      request: {
        ...request,
        method: "POST",
        url: "$base_url/draft",
        bodyType: "json",
        body: '{"draft":true}',
      },
    })
    expect(result).toMatchObject({ status: "done", warnings: [] })
    expect(result.response).toMatchObject({ status: 200, bodyKind: "text" })
    expect(JSON.parse(result.response!.body)).toEqual({
      path: "/draft",
      body: '{"draft":true}',
      token: "Bearer serve-secret-token",
    })
    expect(await readFile(requestFile("users/get"), "utf8")).not.toContain(
      "draft",
    )
    const [entry] = await call("timeline", {
      dir,
      id: "users/get",
    })
    expect(entry).toMatchObject({
      ok: true,
      envName: "local",
      request: { method: "POST" },
    })
    expect(JSON.stringify(entry)).not.toContain("serve-secret-token")
  })

  it("reports binary bodies and failed connections", async () => {
    const { request } = await call("get", { dir, id: "ping" })
    const send = (url: string) =>
      call("send", { dir, environment: "local", request: { ...request, url } })
    expect((await send("$base_url/image")).response).toMatchObject({
      bodyKind: "binary",
      body: "",
      size: 4,
      contentType: "image/png",
    })
    const failed = await send("http://127.0.0.1:1/")
    expect(failed.status).toBe("error")
    expect(failed.error).toContain("connection refused")
    expect(await call("timeline", { dir, id: "ping" })).toHaveLength(2)
  })

  it("shows, saves, and forgets the last binary body of a request", async () => {
    const { request } = await call("get", { dir, id: "ping" })
    const send = (url: string) =>
      call("send", { dir, environment: "local", request: { ...request, url } })
    const image = { dir, id: "ping" }
    expect((await send("$base_url/image")).response!.file).toEqual({
      name: "Ping.png",
      preview: "image",
      details: expect.stringContaining("Content-Type: image/png"),
      complete: true,
    })
    expect(await call("responseBytes", image)).toBe("iVAAAQ==")

    await expect(call("openResponse", image)).rejects.toThrow("Save the")
    const path = join(home, "image.png")
    await writeFile(path, "mine")
    await expect(call("saveResponse", { ...image, path })).rejects.toThrow(
      "already exists",
    )
    expect(await readFile(path, "utf8")).toBe("mine")
    await call("saveResponse", { ...image, path, replace: true })
    expect([...(await readFile(path))]).toEqual([137, 80, 0, 1])
    // As long as a name can be. Windows also limits the whole path.
    const length = process.platform === "win32" ? 100 : 251
    const long = join(home, `${"n".repeat(length)}.png`)
    await call("saveResponse", { ...image, path: long, replace: true })
    expect((await readFile(long)).length).toBe(4)
    // A folder cannot be replaced, and nothing is left beside it.
    await mkdir(join(home, "taken", "inside"), { recursive: true })
    await expect(
      call("saveResponse", {
        ...image,
        path: join(home, "taken"),
        replace: true,
      }),
    ).rejects.toThrow()
    expect((await readdir(home)).filter((it) => it.endsWith(".part"))).toEqual(
      [],
    )

    // It follows a rename, and the next response takes its place.
    await call("rename", { ...image, name: "Pong" })
    await expect(call("responseBytes", image)).rejects.toThrow("no longer here")
    expect(await call("responseBytes", { dir, id: "pong" })).toBe("iVAAAQ==")
    request.id = "pong"
    const pdf = (await send("$base_url/pdf")).response!
    expect(pdf.file).toMatchObject({ preview: "pdf", name: "Ping.pdf" })
    // An SVG is a text and a picture.
    const svg = (await send("$base_url/svg")).response!
    expect(svg.body).toBe("<svg/>")
    expect(svg.file).toMatchObject({ preview: "image", name: "Ping.svg" })
    // Other text is only saved, as the bytes that came.
    const text = (await send("$base_url/ping")).response!
    expect(text.file).toEqual({
      name: expect.stringMatching(/^Ping\.\w+$/),
      complete: true,
    })
    const copy = join(home, "ping.txt")
    await call("saveResponse", { dir, id: "pong", path: copy })
    expect(await readFile(copy, "utf8")).toBe(text.body)
  })

  it("does not show or save a part of a binary body", async () => {
    const { request } = await call("get", { dir, id: "ping" })
    const sent = call(
      "send",
      {
        dir,
        environment: "local",
        request: { ...request, url: "$base_url/slow-image" },
      },
      100,
    )
    await progressed.promise
    await call("cancel", { id: 100 })
    const { status, response } = await sent
    expect(status).toBe("cancelled")
    expect(response!.file).toMatchObject({
      complete: false,
      copyError: expect.stringContaining("Only part"),
    })
    expect(response!.file!.preview).toBeUndefined()
    await expect(call("responseBytes", { dir, id: "ping" })).rejects.toThrow(
      "no longer here",
    )
  })

  it("reports a stream while it arrives, also what comes before a pause", async () => {
    const { request } = await call("get", { dir, id: "ping" })
    const reports: ServeEvent[] = []
    const text = () => reports.map((report) => report.text ?? "").join("")
    /** Waits until the reports have this text; the stream then stays open. */
    const received = (expected: string) => {
      const done = Promise.withResolvers<void>()
      const check = () => text() === expected && done.resolve()
      onReport = (report) => {
        reports.push(report)
        check()
      }
      check()
      return done.promise
    }
    const started = received("")
    const sent = call(
      "send",
      {
        dir,
        environment: "local",
        request: { ...request, url: "$base_url/events" },
      },
      100,
    )
    await progressed.promise
    await started
    let expected = ""
    for (const chunk of [
      "data: \u00e9",
      "1\n\n",
      "data: 2\n\n",
      "data: 3\n\n",
    ]) {
      streamed.enqueue(new TextEncoder().encode(chunk))
      expected += chunk
    }
    await received(expected)

    const [first, ...later] = reports
    expect(first!.head).toMatchObject({
      status: 200,
      contentType: "text/event-stream",
      sentHeaders: { Accept: "*/*" },
    })
    expect(first!.head!.network!.at(-1)!.type).toBe("response")
    expect(later.every(({ head }) => !head)).toBe(true)
    expect(reports.at(-1)!.bytes).toBe(Buffer.byteLength(expected))
    const events = reports.flatMap((report) => report.events)
    expect(events.map(({ data }) => data)).toEqual(["\u00e91", "2", "3"])

    await call("cancel", { id: 100 })
    expect(await sent).toMatchObject({
      status: "cancelled",
      response: { body: expected, events },
    })
  })

  it("reports the size of what is kept after the limit of a stream", async () => {
    const { request } = await call("get", { dir, id: "ping" })
    const sizes: { size: number; text: number }[] = []
    let text = 0
    let bytes = 0
    const total = Promise.withResolvers<void>()
    const chunks = ["data: 1\n\n".repeat(100_001), ": later\n".repeat(2000)]
    const expected = chunks.join("").length
    onReport = (report) => {
      text += report.text?.length ?? 0
      sizes.push({ size: report.size, text })
      bytes = report.bytes
      if (bytes === expected) total.resolve()
    }
    const sent = call(
      "send",
      {
        dir,
        environment: "local",
        request: { ...request, url: "$base_url/events" },
      },
      100,
    )
    await progressed.promise
    for (const chunk of chunks)
      streamed.enqueue(new TextEncoder().encode(chunk))
    await total.promise
    expect(sizes.filter(({ size, text }) => size !== text)).toEqual([])
    await call("cancel", { id: 100 })
    expect((await sent).response).toMatchObject({
      size: text,
      bodyTruncated: true,
    })
    expect(text).toBeLessThan(expected)
  })

  it("reports no text of a binary body", async () => {
    const { request } = await call("get", { dir, id: "ping" })
    const reported = Promise.withResolvers<ServeEvent>()
    onReport = (report) => report.bytes && reported.resolve(report)
    const sent = call(
      "send",
      {
        dir,
        environment: "local",
        request: { ...request, url: "$base_url/slow-image" },
      },
      100,
    )
    expect(await reported.promise).not.toHaveProperty("text")
    await call("cancel", { id: 100 })
    await sent
  })

  it("cancels a request", async () => {
    const { request } = await call("get", { dir, id: "ping" })
    const sent = call(
      "send",
      {
        dir,
        environment: "local",
        request: { ...request, url: "$base_url/slow" },
      },
      100,
    )
    await entered.promise
    await call("cancel", { id: 100 })
    expect(await sent).toMatchObject({ status: "cancelled" })
  })

  // Windows ends a process that gets a signal.
  it.skipIf(process.platform === "win32")(
    "saves the history of running requests after Ctrl+C",
    async () => {
      const { request } = await call("get", { dir, id: "ping" })
      const sent = call("send", {
        dir,
        environment: "local",
        request: { ...request, url: "$base_url/slow" },
      })
      await entered.promise
      child.kill("SIGINT")
      child.stdin.end()
      expect(await child.exited).toBe(0)
      expect(await sent).toMatchObject({ status: "cancelled" })
      expect(
        await readFile(join(dir, ".timeline", "ping.yml"), "utf8"),
      ).toContain("cancelled: true")
    },
  )

  it("creates, renames, and deletes requests with their history", async () => {
    const created = await call("create", {
      dir,
      folder: "users",
      name: "List users",
      request: { method: "GET", url: "$base_url/users" },
    })
    expect(created).toEqual({ id: "users/list-users" })
    await expect(
      call("create", { dir, folder: "users", name: "Get", request: {} }),
    ).rejects.toThrow('"users/get" already exists')
    const { request } = await call("get", { dir, ...created })
    await call("send", { dir, request, environment: "local" })

    const renamed = await call("rename", { dir, ...created, name: "All users" })
    expect(renamed).toEqual({ id: "users/all-users" })
    expect(existsSync(requestFile("users/list-users"))).toBe(false)
    expect(await call("timeline", { dir, ...renamed })).toHaveLength(1)

    await call("remove", { dir, ...renamed })
    expect(existsSync(requestFile("users/all-users"))).toBe(false)
  })

  it("edits the method and URL of a request and moves it", async () => {
    const { version } = await call("get", { dir, id: "ping" })
    const edited = {
      name: "Ping",
      folder: "users",
      request: { method: "POST" as const, url: "$base_url/new", params: [] },
    }
    expect(
      await call("rename", { dir, id: "ping", version, ...edited }),
    ).toEqual({ id: "users/ping" })
    expect(existsSync(requestFile("ping"))).toBe(false)
    const { request } = await call("get", { dir, id: "users/ping" })
    expect(request).toMatchObject({ method: "POST", url: "$base_url/new" })

    // A failed edit changes nothing.
    const id = "users/ping"
    await expect(
      call("rename", { dir, id, ...edited, name: "Get" }),
    ).rejects.toThrow('"users/get" already exists')
    expect((await call("get", { dir, id })).request).toEqual(request)

    // Without a folder it stays where it is.
    expect(await call("rename", { dir, id, name: "Pong" })).toEqual({
      id: "users/pong",
    })
  })

  it("refuses to rename a draft over a change on disk", async () => {
    const { version } = await call("get", { dir, id: "ping" })
    await writeFile(requestFile("ping"), "name: Other\nmethod: GET\nurl: /x\n")
    const rename = { dir, id: "ping", name: "Pong" }
    await expect(call("rename", { ...rename, version })).rejects.toMatchObject({
      code: "conflict",
    })
    expect(existsSync(requestFile("ping"))).toBe(true)
    expect(await call("rename", rename)).toEqual({ id: "pong" })
  })

  it("never deletes collection or folder settings", async () => {
    await writeFile(join(dir, "users", "folder.yml"), "name: Users\n")
    for (const id of ["settings", "users/folder"])
      await expect(call("remove", { dir, id })).rejects.toThrow("reserved")
    expect(existsSync(requestFile("settings"))).toBe(true)
    expect(existsSync(requestFile("users/folder"))).toBe(true)
  })

  it("saves no history when the limit is zero", async () => {
    const settings = await readFile(requestFile("settings"), "utf8")
    await writeFile(
      requestFile("settings"),
      `${settings}timeline_max_entries: 0\n`,
    )
    const { request } = await call("get", { dir, id: "ping" })
    const result = await call("send", { dir, request, environment: "local" })
    expect(result.status).toBe("done")
    expect(existsSync(join(dir, ".timeline"))).toBe(false)
  })

  it("keeps hook requests and existing folders", async () => {
    await expect(call("remove", { dir, id: "users/get" })).rejects.toThrow(
      "setup hook",
    )
    await expect(
      call("rename", { dir, id: "users/get", name: "Other" }),
    ).rejects.toThrow("setup hook")
    expect(existsSync(requestFile("users/get"))).toBe(true)
    await expect(
      call("createFolder", { dir, parent: "", name: "Users" }),
    ).rejects.toThrow("already exists")
    expect(
      await call("createFolder", { dir, parent: "users", name: "Admins" }),
    ).toEqual({ path: "users/admins" })
  })

  it("edits folder.yml and keeps what the app does not show", async () => {
    const file = requestFile("users/folder")
    // Without the file, the folder has its own name and inherits.
    const { folder, version } = await call("folder", { dir, path: "users" })
    expect(folder).toEqual({
      path: "users",
      name: "users",
      headers: {},
      auth: { type: "inherit" },
    })

    await writeFile(file, "meta:\n  seq: 2\ntags:\n  - smoke\n")
    const save = (change: object, version?: string) =>
      call("saveFolder", { dir, folder: { ...folder, ...change }, version })
    await expect(save({ name: "Mine" }, version)).rejects.toMatchObject({
      code: "conflict",
    })
    expect(await readFile(file, "utf8")).not.toContain("Mine")

    const read = await call("folder", { dir, path: "users" })
    const saved = await call("saveFolder", {
      dir,
      folder: {
        ...read.folder,
        name: " People ",
        headers: { "X-Team": { value: "a", enabled: false } },
        auth: { type: "none" },
        tests: "test('ok', () => {})",
      },
      version: read.version,
    })
    expect(saved.folder).toEqual({
      path: "users",
      name: "People",
      seq: 2,
      tags: ["smoke"],
      headers: { "X-Team": { value: "a", enabled: false } },
      auth: { type: "none" },
      tests: "test('ok', () => {})",
    })
    expect(await call("folder", { dir, path: "users" })).toEqual(saved)

    await expect(save({ name: " " })).rejects.toThrow("Enter a name")
    await expect(save({ path: "../outside" })).rejects.toThrow(
      "must not contain",
    )
    await expect(call("folder", { dir, path: "gone" })).rejects.toThrow()
  })

  it("deletes a folder, but not with a hook or outside the collection", async () => {
    await expect(call("removeFolder", { dir, path: "users" })).rejects.toThrow(
      "setup hook",
    )
    expect(existsSync(requestFile("users/get"))).toBe(true)
    for (const path of ["", "..", "../collection"])
      await expect(call("removeFolder", { dir, path })).rejects.toThrow(
        "invalid",
      )
    // Its name only starts like the folder of the hook.
    const { path } = await call("createFolder", {
      dir,
      parent: "",
      name: "user",
    })
    await call("removeFolder", { dir, path })
    expect(existsSync(join(dir, path))).toBe(false)
    expect(existsSync(requestFile("ping"))).toBe(true)
  })

  const ids = async () => {
    const list = (items: CollectionTreeItem[]): string[] =>
      items.flatMap((item) =>
        item.type === "request"
          ? [item.id]
          : [`${item.path}/`, ...list(item.children)],
      )
    return list((await call("open", { dir })).tree)
  }
  const add = async (id: string, text = "") => {
    await mkdir(join(requestFile(id), ".."), { recursive: true })
    await writeFile(
      requestFile(id),
      `# About ${id}\nname: ${id}\nmethod: GET\nurl: /${id}\n${text}`,
    )
  }

  it("puts requests and folders in another order", async () => {
    for (const id of ["a/one", "a/three", "a/two", "b/x", "c/x"]) await add(id)
    const inside = async () =>
      (await ids()).filter((id) => /^a\/./.test(id)).join(" ")
    const { version } = await call("get", { dir, id: "a/one" })
    const { requests } = await call("move", {
      dir,
      from: "a/three",
      parent: "a",
      before: null,
    })
    expect(await inside()).toBe("a/one a/two a/three")
    // Only what comes before it needs a place, and keeps its comments.
    expect(requests.map(({ file }) => file.request.id)).toEqual([
      "a/one",
      "a/two",
    ])
    expect(requests[0]!.was).toBe(version)
    expect(await readFile(requestFile("a/one"), "utf8")).toBe(
      "# About a/one\nname: a/one\nseq: 1\nmethod: GET\nurl: /a/one\n",
    )
    expect(await readFile(requestFile("a/three"), "utf8")).not.toContain("seq")

    await call("move", { dir, from: "a/three", parent: "a", before: "a/one" })
    expect(await inside()).toBe("a/three a/one a/two")
    // Without a neighbor, it goes back to its place by name.
    await call("move", { dir, from: "a/three", parent: "a" })
    expect(await inside()).toBe("a/one a/two a/three")

    // One with a layout of its own is written again.
    await writeFile(join(dir, "b/folder.yml"), "meta: { name: B }\n")
    await writeFile(join(dir, "c/folder.yml"), "# Mine\nmeta:\n  name: C\n")
    await call("move", { dir, from: "c/", parent: "", before: "a/" })
    await call("move", { dir, from: "b/", parent: "", before: "a/" })
    expect((await ids()).filter((id) => /^.\/$/.test(id))).toEqual([
      "c/",
      "b/",
      "a/",
    ])
    expect(await readFile(join(dir, "c/folder.yml"), "utf8")).toBe(
      "# Mine\nmeta:\n  name: C\n  seq: 1\n",
    )
    await expect(
      call("move", { dir, from: "c/", parent: "", before: "gone/" }),
    ).rejects.toThrow('"gone/" is no longer there')
  })

  it("moves requests and folders with their history", async () => {
    await add("a/one", "seq: 7\n")
    await add("a/deep/two")
    await writeFile(join(dir, "a/deep/notes.txt"), "Mine")
    const { request } = await call("get", { dir, id: "a/deep/two" })
    await call("send", { dir, request: { ...request, url: `${http.url}ok` } })
    expect(await call("timeline", { dir, id: "a/deep/two" })).toHaveLength(1)

    expect(
      await call("move", { dir, from: "a/deep/", parent: "users" }),
    ).toMatchObject({ to: "users/deep/", requests: [], folders: [] })
    expect(await readFile(join(dir, "users/deep/notes.txt"), "utf8")).toBe(
      "Mine",
    )
    expect(existsSync(join(dir, "a/deep"))).toBe(false)
    expect(await call("timeline", { dir, id: "users/deep/two" })).toHaveLength(
      1,
    )

    await chmod(requestFile("users/deep/two"), 0o600)
    await call("move", { dir, from: "users/deep/two", parent: "" })
    if (process.platform !== "win32")
      expect((await stat(requestFile("two"))).mode & 0o777).toBe(0o600)
    expect(await call("timeline", { dir, id: "two" })).toHaveLength(1)
    expect(await readFile(requestFile("two"), "utf8")).toStartWith("# About")
    // Its place was in the other folder.
    await call("move", { dir, from: "a/one", parent: "users" })
    expect(await readFile(requestFile("users/one"), "utf8")).not.toContain(
      "seq",
    )
  })

  it.skipIf(process.platform === "win32")(
    "says which places it saved before a failure",
    async () => {
      for (const id of ["a/one", "a/three", "a/two"]) await add(id)
      await chmod(requestFile("a/two"), 0o444)
      const { requests, warning } = await call("move", {
        dir,
        from: "a/one",
        parent: "a",
        before: null,
      })
      expect(warning).toStartWith("The order could not be saved")
      expect(requests.map(({ file }) => file.request.id)).toEqual(["a/three"])
    },
  )

  it.skipIf(process.platform === "win32")(
    "leaves one file when the old one cannot be deleted",
    async () => {
      await add("a/one")
      await add("b/two")
      await chmod(join(dir, "a"), 0o555)
      const move = () => call("move", { dir, from: "a/one", parent: "b" })
      await expect(move()).rejects.toThrow()
      expect(existsSync(requestFile("a/one"))).toBe(true)
      expect(existsSync(requestFile("b/one"))).toBe(false)
      await chmod(join(dir, "a"), 0o755)
      expect(await move()).toMatchObject({ to: "b/one" })
    },
  )

  it("finds the files that a folder has under another name", async () => {
    await add("used/x")
    await add("used-too/x")
    await writeFile(join(dir, "used/pre.js"), "")
    await symlink(join(dir, "used"), join(dir, "alias"), "junction")
    await add("run", "scripts:\n  pre: ./alias/pre.js\n")
    await add("near", "scripts:\n  pre: ./used-too/pre.js\n")
    await add("b/two")
    await expect(
      call("move", { dir, from: "used/", parent: "b" }),
    ).rejects.toThrow("./alias/pre.js")
    await writeFile(requestFile("run"), "name: run\nmethod: GET\nurl: /\n")
    expect(
      await call("move", { dir, from: "used/", parent: "b" }),
    ).toMatchObject({ to: "b/used/" })
  })

  it("refuses moves that would break or replace something", async () => {
    await add("a/ping", "scripts:\n  pre: ./a/lib/pre.js\n")
    await add("ping")
    await add("b/a/x")
    const move = (from: string, parent: string) =>
      call("move", { dir, from, parent })
    await expect(move("a/ping", "")).rejects.toThrow('"ping" already exists')
    await expect(move("b/a/", "")).rejects.toThrow('"a" already exists')
    await expect(move("b/", "b/a")).rejects.toThrow("into itself")
    await expect(move("b/", "gone")).rejects.toThrow("no longer there")
    await expect(move("a/", "b")).rejects.toThrow("./a/lib/pre.js")
    await expect(move("../b/", "")).rejects.toThrow()
    await expect(move("ping", "../..")).rejects.toThrow()
    await writeFile(
      join(dir, "settings.yml"),
      "schema_version: 2\ntls:\n  ca_bundle: ./b/ca.pem\n",
    )
    await expect(move("b/", "users")).rejects.toThrow("./b/ca.pem")
    await writeFile(join(dir, "settings.yml"), "schema_version: 2\n")
    await call("changeCollection", {
      dir,
      change: { hooks: { setup: "b/a/x" } },
    })
    await expect(move("b/", "a")).rejects.toThrow("setup hook")
    await expect(move("b/a/x", "")).rejects.toThrow("setup hook")
    expect(await ids()).toEqual(
      expect.arrayContaining(["a/ping", "ping", "b/a/x"]),
    )
  })

  it("remembers the tabs of folders like the terminal app", async () => {
    await call("remember", { dir, folderTabs: { users: "auth" } })
    expect((await call("open", { dir })).folderTabs).toEqual({ users: "auth" })
    await call("remember", { dir, folderTabs: { users: "meta" } })
    expect((await call("open", { dir })).folderTabs).toEqual({})
  })

  it("returns the activity of a folder in one environment", async () => {
    const requests = [{ id: "users/get", name: "Get", method: "GET" as const }]
    const activity = (change = {}) =>
      call("folderActivity", { dir, path: "users", requests, ...change })
    expect(await activity()).toMatchObject({
      empty: true,
      summary: { sent: "0 of 1 request" },
      requests: [{ name: "Get", state: "never-sent" }],
    })
    const { request } = await call("get", { dir, id: "users/get" })
    await call("send", { dir, request })
    const sent = await activity()
    expect(sent.empty).toBe(false)
    expect(sent.requests[0]).toMatchObject({ state: "sent", completed: 1 })
    expect(await activity({ environment: "other" })).toMatchObject({
      onlyElsewhere: true,
      note: "No saved sends in other. Other environments have some.",
    })
    await expect(
      activity({ requests: [{ ...requests[0], id: "../get" }] }),
    ).rejects.toThrow("invalid request id")
  })

  it("exports the activity of a folder and an entry of the history", async () => {
    const { request } = await call("get", { dir, id: "users/get" })
    await call("send", { dir, environment: "local", request })
    const activity = {
      dir,
      path: "users",
      environment: "local",
      requests: [{ id: "users/get", name: "Get", method: "GET" as const }],
    }
    const file = join(home, "activity.csv")
    expect(await call("exportActivity", { ...activity, file })).toEqual({
      path: file,
    })
    const csv = await readFile(file, "utf8")
    expect(csv).toContain(",Get,GET,sent,1,")
    // Only the dialog of the system asks before it replaces a file.
    await expect(
      call("exportActivity", { ...activity, file }),
    ).rejects.toThrow()
    expect(await readFile(file, "utf8")).toBe(csv)
    await call("exportActivity", { ...activity, file, replace: true })

    const [entry] = await call("timeline", { dir, id: "users/get" })
    const target = { dir, id: "users/get", entry: entry! }
    const saved = join(home, "entry.yml")
    await call("exportEntry", { ...target, file: saved })
    const text = await readFile(saved, "utf8")
    expect(text).toContain("status: 200")
    expect(text).not.toContain("serve-secret-token")
    await expect(
      call("exportEntry", { ...target, id: "../get", file: saved }),
    ).rejects.toThrow("invalid request id")
  })

  it("installs the skill for agents, but never over another one", async () => {
    expect(await call("installSkill")).toMatchObject({ action: "installed" })
    const skill = join(home, ".agents/skills/noodle-use/SKILL.md")
    expect(existsSync(skill)).toBe(true)
    // Two at once share one installation.
    const both = [call("installSkill"), call("installSkill")]
    expect(await Promise.all(both)).toMatchObject([
      { action: "updated" },
      { action: "updated" },
    ])
    await rm(join(home, ".agents"), { recursive: true })
    await mkdir(join(home, ".agents/skills/noodle-use"), { recursive: true })
    await writeFile(skill, "mine")
    await expect(call("installSkill")).rejects.toThrow("--force")
    expect(await readFile(skill, "utf8")).toBe("mine")
  })

  const RUN = {
    environment: "local",
    failFast: false,
    delayMs: 0,
  }

  it("runs requests in order, reports each step, and keeps what they got", async () => {
    const steps: string[] = []
    onStep = (step) =>
      steps.push(
        step.type === "start"
          ? `start ${step.requests.map(({ id, stage }) => `${id} ${stage}`)}`
          : step.type === "done"
            ? `done ${step.id} ${step.outcome} ${step.status}`
            : `${step.type} ${step.id}`,
      )
    await writeFile(
      requestFile("users/check"),
      "name: Check\nmethod: GET\nurl: $base_url/check\ntags: [smoke]\nassert:\n  - expression: status\n    operator: equals\n    value: 201\n",
    )
    await writeFile(join(dir, "users", "folder.yml"), "tags: [people]\n")
    expect(await call("open", { dir })).toMatchObject({
      tags: {
        "users/": ["people"],
        "users/get": ["people"],
        "users/check": ["people", "smoke"],
      },
      hooks: { setup: "users/get" },
    })
    await expect(call("run", { dir, ...RUN, ids: [] })).rejects.toThrow(
      "Select a request to run",
    )

    const result = await call("run", {
      dir,
      ...RUN,
      ids: ["users/check", "ping"],
    })
    expect(result).toMatchObject({
      cancelled: false,
      summary: { requestSuccesses: 2, requestFailures: 1 },
    })
    expect(steps).toEqual([
      "start users/get setup,users/check main,ping main",
      "sending users/get",
      "done users/get passed 200",
      "sending users/check",
      "done users/check failed 200",
      "sending ping",
      "done ping passed 200",
    ])
    const entry = await call("runEntry", { dir, id: "users/get" })
    expect(entry.response?.status).toBe(200)
    expect(JSON.stringify(entry)).not.toContain("serve-secret-token")
  })

  it("says why a run did not start, and keeps the results of the last one", async () => {
    await call("run", { dir, ...RUN, ids: ["ping"] })
    await writeFile(
      requestFile("broken"),
      "name: Broken\nmethod: GET\nurl: $base_url/x\nscripts:\n  pre: const = 3\n",
    )
    const result = await call("run", { dir, ...RUN, ids: ["broken"] })
    expect(result).toEqual({
      failure: expect.stringMatching(/^Pre Script in request: broken\n/),
    })
    expect((await call("runEntry", { dir, id: "ping" })).request.id).toBe(
      "ping",
    )
    await expect(call("runEntry", { dir, id: "broken" })).rejects.toThrow(
      "The result is no longer here",
    )
  })

  it("says when a long run did not keep the results of a request", async () => {
    const check = `  - expression: status\n    operator: equals\n    value: "${"x".repeat(9000)}"\n`
    await writeFile(
      requestFile("ping"),
      `name: Ping\nmethod: GET\nurl: $base_url/ping\nassert:\n${check.repeat(60)}`,
    )
    await writeFile(
      join(dir, "rows.csv"),
      `n\n${Array.from({ length: 12 }, (_, n) => n).join("\n")}\n`,
    )
    await call("run", { dir, ...RUN, ids: ["ping"], dataPath: "./rows.csv" })
    const entry = (iteration: number) =>
      call("runEntry", { dir, id: "ping", iteration })
    const last = await entry(11)
    expect(last.resultsOmitted).toBe(true)
    expect(last.assertions).toBeUndefined()
    expect(last.response?.status).toBe(200)
    expect(last.error?.message).toBe("Expected values to be equal")
  })

  it("stops a run and skips the rest", async () => {
    await writeFile(
      requestFile("a-slow"),
      "name: Slow\nmethod: GET\nurl: $base_url/slow\n",
    )
    const skipped: string[] = []
    onStep = (step) => step.type === "skipped" && skipped.push(step.id)
    const running = call(
      "run",
      { dir, ...RUN, ids: ["a-slow", "ping"] },
      ++nextId,
    )
    const id = nextId
    await entered.promise
    await call("cancel", { id })
    expect(await running).toMatchObject({
      cancelled: true,
      summary: { requestSuccesses: 1 },
    })
    expect(skipped).toEqual(["ping"])

    // Also at once, before the first request.
    const next = call("run", { dir, ...RUN, ids: ["ping"] })
    await call("cancel", { id: nextId })
    expect(await next).toMatchObject({ summary: { requestSuccesses: 0 } })
  })

  it("repeats a run for each row of a data file", async () => {
    await writeFile(join(dir, "users.csv"), "user\nann\nbob\n")
    const runData = (path: string) => call("runData", { dir, path })
    expect(await runData("./users.csv")).toEqual({ rows: 2 })
    await expect(runData("./other.csv")).rejects.toThrow(
      "This file does not exist",
    )
    await writeFile(
      requestFile("ping"),
      "name: Ping\nmethod: GET\nurl: $base_url/$user\n",
    )
    let iterations: number | undefined
    onStep = (step) => {
      if (step.type === "start") iterations = step.iterations
    }
    await call("run", { dir, ...RUN, ids: ["ping"], dataPath: "./users.csv" })
    expect(iterations).toBe(2)
    const second = await call("runEntry", { dir, id: "ping", iteration: 1 })
    expect(second.request.url).toEndWith("/bob")
  })
})
