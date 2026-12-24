import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test"
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { runImport, type ImportOptions } from "../../src/app/import"
import { openApiImporter } from "../../src/converters/openapi/index"
import { swaggerImporter } from "../../src/converters/swagger/index"

const command = process.env.NOODLE_TEST_BINARY
  ? [resolve(process.env.NOODLE_TEST_BINARY)]
  : [process.execPath, resolve("src/app/cli.ts")]
const PATHS = { "/pets": { get: { summary: "List pets" } } }
const SPEC = {
  openapi: "3.0.3",
  info: { title: "Pets" },
  servers: [{ url: "https://api.example.com/v1" }],
  paths: PATHS,
}
const YAML = `openapi: 3.0.3
info: { title: Pets }
servers: [{ url: "https://api.example.com/v1" }]
paths:
  /pets:
    get: { summary: List pets }
`

let dir: string
let out: string
const servers: Bun.Server<undefined>[] = []

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "noodle-import-url-"))
  out = join(dir, "out")
  await mkdir(out)
})
afterEach(async () => {
  for (const server of servers.splice(0)) await server.stop(true)
  await rm(dir, { recursive: true, force: true })
})

function serve(
  handler: (request: Request, url: URL) => Response | Promise<Response>,
): string {
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: (request) => handler(request, new URL(request.url)),
  })
  servers.push(server)
  return `http://127.0.0.1:${server.port}`
}

const importUrl = (source: string, options: Partial<ImportOptions> = {}) =>
  runImport({
    source,
    outputDir: out,
    silent: true,
    proxyPolicy: { kind: "direct", source: "global" },
    ...options,
  })

async function failure(source: string, options?: Partial<ImportOptions>) {
  const error = await importUrl(source, options).then(
    () => undefined,
    (e: unknown) => e as Error,
  )
  expect(error).toBeInstanceOf(Error)
  expect(await readdir(out)).toEqual([])
  return error!
}

async function snapshot(root: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {}
  for (const entry of await readdir(root, {
    recursive: true,
    withFileTypes: true,
  }))
    if (entry.isFile()) {
      const path = join(entry.parentPath, entry.name)
      files[path.slice(root.length)] = (await readFile(path, "utf8")).replace(
        /collection_id: .+/,
        "collection_id: <id>",
      )
    }
  return files
}

describe("import from a URL", () => {
  it("creates the same collection as the local file, for JSON and YAML", async () => {
    const base = serve((_, url) =>
      url.pathname === "/spec.yml" ? new Response(YAML) : Response.json(SPEC),
    )
    const local = join(dir, "spec.json")
    await writeFile(local, JSON.stringify(SPEC))
    const expected = await snapshot(
      (await importUrl(local, { outputDir: join(dir, "local") })).path,
    )
    expect(Object.values(expected).join()).toContain("List pets")

    const json = await importUrl(`${base}/spec.json`)
    expect(await snapshot(json.path)).toEqual(expected)
    const yaml = await importUrl(`HTTP${base.slice(4)}/spec.yml`, {
      outputDir: join(dir, "yaml"),
    })
    expect(await snapshot(yaml.path)).toEqual(expected)
  })

  it("follows redirects and resolves servers against the final URL", async () => {
    const final = serve((_, url) =>
      url.pathname === "/docs/openapi.json"
        ? Response.json({ ...SPEC, servers: [{ url: "v1" }] })
        : new Response(null, { status: 404 }),
    )
    const start = serve(() =>
      Response.redirect(`${final}/docs/openapi.json?token=sekret`, 302),
    )
    const { path } = await importUrl(`${start}/spec`)
    expect(
      await readFile(join(path, ".environments/default.env"), "utf8"),
    ).toBe(`base_url=${final}/docs/v1\n`)
  })

  it("sends URL credentials only to their own origin", async () => {
    const seen: [string, string | null][] = []
    let first = ""
    const other = serve((request, url) => {
      seen.push([`other${url.pathname}`, request.headers.get("authorization")])
      return Response.redirect(`${first}/spec`, 302)
    })
    first = serve((request, url) => {
      seen.push([`first${url.pathname}`, request.headers.get("authorization")])
      if (url.pathname === "/a") return Response.redirect("/b", 302)
      if (url.pathname === "/b")
        return Response.redirect(
          `${other.replace("//", "//evil:creds@")}/c`,
          307,
        )
      return Response.json(SPEC)
    })
    await importUrl(`${first.replace("//", "//user:pw@")}/a`)
    const basic = `Basic ${btoa("user:pw")}`
    expect(seen).toEqual([
      ["first/a", basic],
      ["first/b", basic],
      ["other/c", null],
      ["first/spec", null],
    ])
  })

  it("stops after five redirects and rejects other schemes", async () => {
    let requests = 0
    const base = serve((_, url) => {
      requests++
      const step = Number(url.pathname.slice(1))
      if (url.pathname === "/file")
        return Response.redirect("file:///etc/passwd", 302)
      if (url.pathname === "/loop") return Response.redirect("/loop", 302)
      return step === 5
        ? Response.json(SPEC)
        : Response.redirect(`/${step + 1}`, 302)
    })
    expect((await failure(`${base}/loop`)).message).toContain(
      "more than 5 redirects",
    )
    expect(requests).toBe(6)
    expect((await failure(`${base}/file`)).message).toContain(
      "unsupported URL scheme",
    )
    await importUrl(`${base}/0`)
  })

  it("rejects HTTP errors, empty bodies, and unknown formats without writing", async () => {
    const base = serve((_, url) => {
      if (url.pathname === "/missing")
        return new Response("no", { status: 404 })
      if (url.pathname === "/empty") return new Response(" \n")
      return new Response("<html></html>")
    })
    expect((await failure(`${base}/missing`)).message).toBe(
      `cannot download ${base}/missing: HTTP 404`,
    )
    expect((await failure(`${base}/empty`)).message).toContain("body is empty")
    expect((await failure(`${base}/docs?token=sekret`)).message).toStartWith(
      `cannot detect format of "${base}/docs". Supported:`,
    )
  })

  it("does not quote the downloaded page in a parse error", async () => {
    const base = serve(
      (_, url) => new Response(`<a href="/login?next=${url.href}">: x: y`),
    )
    const { message } = await failure(`${base}/spec?token=sekret`, {
      format: "openapi",
    })
    expect(message).toContain("failed to parse spec")
    expect(message).not.toContain("sekret")
  })

  it("hides URL secrets that the document repeats in an import error", async () => {
    let repeated = ""
    const base = serve((_, url) =>
      Response.json({ openapi: repeated || url.href, paths: {} }),
    )
    const source = `${base.replace("//", "//admin:p%40ss@")}/spec?token=sek%2Fret&version=2`
    for (repeated of ["", "sek/ret", "sek%2Fret", "admin", "p@ss", "p%40ss"]) {
      const { message } = await failure(source)
      expect(message).toContain("unsupported openapi version")
      expect(message).not.toMatch(/sek|ret|version=2|admin|p@ss|p%40ss/)
    }
  })

  it("limits the decoded body while reading", async () => {
    const megabyte = new Uint8Array(1024 * 1024)
    const base = serve((_, url) =>
      url.pathname === "/gzip"
        ? new Response(Bun.gzipSync(new Uint8Array(21 * 1024 * 1024)), {
            headers: { "content-encoding": "gzip" },
          })
        : // Endless and without Content-Length.
          new Response(
            new ReadableStream({
              pull: (controller) => controller.enqueue(megabyte),
            }),
          ),
    )
    for (const path of ["/stream", "/gzip"])
      expect((await failure(base + path)).message).toBe(
        `cannot download ${base}${path}: larger than 20 MiB`,
      )
  })

  it("closes a stalled connection when a compressed body is too large", async () => {
    const closed = Promise.withResolvers<void>()
    const base = serve((request) => {
      request.signal.addEventListener("abort", () => closed.resolve())
      return new Response(
        new ReadableStream({
          start: (controller) =>
            controller.enqueue(
              Bun.gzipSync(new Uint8Array(21 * 1024 * 1024)).subarray(0, -8),
            ),
        }),
        { headers: { "content-encoding": "gzip" } },
      )
    })
    expect((await failure(`${base}/spec`)).message).toContain("20 MiB")
    await closed.promise
  })

  it("times out while waiting for headers and while reading the body", async () => {
    const base = serve((_, url) =>
      url.pathname === "/headers"
        ? new Promise<Response>(() => {})
        : new Response(
            new ReadableStream({
              start: (controller) => controller.enqueue(new Uint8Array(8)),
            }),
          ),
    )
    const original = AbortSignal.timeout.bind(AbortSignal)
    const timeout = spyOn(AbortSignal, "timeout").mockImplementation(() =>
      original(50),
    )
    try {
      for (const path of ["/headers", "/body"])
        expect((await failure(base + path)).message).toBe(
          `cannot download ${base}${path}: timed out after 30 seconds`,
        )
      expect(timeout.mock.calls).toEqual([[30_000], [30_000]])
    } finally {
      timeout.mockRestore()
    }
  })

  it("cancels a download without writing", async () => {
    const started = Promise.withResolvers<void>()
    const base = serve(() => {
      started.resolve()
      return new Promise<Response>(() => {})
    })
    const controller = new AbortController()
    let downloaded = false
    const result = failure(`${base}/spec`, {
      signal: controller.signal,
      onDownloaded: () => (downloaded = true),
    })
    await started.promise
    controller.abort()
    expect((await result).name).toBe("AbortError")
    expect(downloaded).toBe(false)
  })

  it("hides credentials and the query string in every error", async () => {
    const base = serve((_, url) =>
      url.pathname === "/redirect"
        ? Response.redirect("/missing?token=sekret", 302)
        : new Response("no", { status: 404 }),
    )
    const closed = Bun.serve({ port: 0, fetch: () => new Response() })
    const port = closed.port
    await closed.stop(true)
    const withSecrets = (url: string) =>
      `${url.replace("//", "//user:hunter2@")}?token=sekret#sekret`
    for (const source of [
      withSecrets(`${base}/missing`),
      withSecrets(`${base}/redirect`),
      withSecrets(`http://127.0.0.1:${port}/spec`),
      "http://user:hunter2@/spec?token=sekret",
    ]) {
      const error = await failure(source)
      expect(Bun.inspect(error)).not.toMatch(/hunter2|token=/)
      expect(error.cause).toBeUndefined()
    }
  })
})

describe("import from a URL with the CLI", () => {
  async function cli(args: string[], env: Record<string, string> = {}) {
    const child = Bun.spawn([...command, "import", ...args, "-o", out], {
      cwd: dir,
      env: {
        ...process.env,
        HOME: dir,
        USERPROFILE: dir,
        HTTP_PROXY: "",
        http_proxy: "",
        NO_PROXY: "",
        no_proxy: "",
        ...env,
      },
      stdout: "pipe",
      stderr: "pipe",
    })
    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ])
    return { stdout, stderr, code }
  }

  it("downloads through the system proxy and the configured global proxy", async () => {
    const targets: string[] = []
    const proxy = serve((request) => {
      targets.push(request.headers.get("host")!)
      return Response.json(SPEC)
    })
    const system = await cli(["http://system.invalid/spec.json", "--json"], {
      HTTP_PROXY: proxy,
      http_proxy: proxy,
    })
    expect(JSON.parse(system.stdout)).toMatchObject({ status: "success" })

    await mkdir(join(dir, ".config/noodle"), { recursive: true })
    await writeFile(
      join(dir, ".config/noodle/config.yml"),
      `proxy:\n  mode: custom\n  url: ${proxy}\n`,
    )
    await rm(out, { recursive: true })
    const custom = await cli(["http://custom.invalid/spec.json", "--json"])
    expect(JSON.parse(custom.stdout)).toMatchObject({ status: "success" })
    expect(targets).toEqual(["system.invalid", "custom.invalid"])
  })

  it("reports a failed download without URL secrets", async () => {
    const base = serve(() => new Response("no", { status: 404 }))
    const source = `${base.replace("//", "//user:hunter2@")}/spec?token=sekret`
    const message = `cannot download ${base}/spec: HTTP 404`
    const json = await cli([source, "--json"])
    expect(json.code).toBe(1)
    expect(JSON.parse(json.stdout)).toEqual({
      status: "error",
      data: null,
      errors: [message],
    })
    const human = await cli([source])
    expect(human).toEqual({
      stdout: "",
      stderr: `error: ${message}\n`,
      code: 1,
    })
    expect(await readdir(out)).toEqual([])
  })
})

describe("server resolution", () => {
  const DOCUMENT = "http://host.test:8000/docs/openapi.json"
  const openapi = (version: string, servers?: unknown, url?: string) => {
    const { collection, environments } = openApiImporter.import(
      JSON.stringify({
        openapi: version,
        paths: PATHS,
        ...(servers === undefined ? {} : { servers }),
      }),
      url,
    )
    const item = collection.items[0]!
    return {
      vars: environments.map(({ vars }) => vars),
      url: item.type === "request" ? item.data.url : undefined,
    }
  }

  for (const version of ["3.0.3", "3.1.0"]) {
    it(`uses the document origin when OpenAPI ${version} has no servers`, () => {
      for (const servers of [undefined, []])
        expect(openapi(version, servers, DOCUMENT)).toEqual({
          vars: [{ base_url: "http://host.test:8000" }],
          url: "$base_url/pets",
        })
    })

    it(`resolves relative OpenAPI ${version} servers and keeps absolute ones`, () => {
      for (const [server, expected] of [
        ["/v1", "http://host.test:8000/v1"],
        ["/v1/", "http://host.test:8000/v1"],
        ["/", "http://host.test:8000"],
        ["", "http://host.test:8000"],
        ["v1", "http://host.test:8000/docs/v1"],
        ["../v1", "http://host.test:8000/v1"],
        ["//api.test/v1", "http://api.test/v1"],
        ["https://api.test/v1", "https://api.test/v1"],
        ["/\\[", "/\\["],
      ])
        expect(openapi(version, [{ url: server }], DOCUMENT)).toEqual({
          vars: [{ base_url: expected! }],
          url: "$base_url/pets",
        })
    })
  }

  it("keeps encoded braces and the query of a relative server", () => {
    for (const [server, expected] of [
      ["/v1/%7Bid%7D", "http://host.test:8000/v1/%7Bid%7D"],
      ["/v1/?prefix=/", "http://host.test:8000/v1?prefix=/"],
    ])
      expect(openapi("3.0.3", [{ url: server }], DOCUMENT).vars).toEqual([
        { base_url: expected! },
      ])
  })

  it("tells placeholders from encoded braces, also in long servers", () => {
    const variables = { id: { default: "v1" } }
    for (const [url, expected] of [
      ["/v1/%7Bid%7D/{id}", "http://host.test:8000/v1/%7Bid%7D/$id/pets"],
      ["/literal%7B/{id}", "http://host.test:8000/literal%7B/$id/pets"],
    ])
      expect(openapi("3.0.3", [{ url, variables }], DOCUMENT)).toEqual({
        vars: [{ id: "v1" }],
        url: expected,
      })
    // Quadratic scanning would exceed the test timeout.
    for (const part of ["%7B", "/"]) {
      const url = `/v1/${part.repeat(500_000)}x`
      expect(openapi("3.0.3", [{ url }], DOCUMENT).vars).toEqual([
        { base_url: `http://host.test:8000${url}` },
      ])
    }
  })

  it("sets base_url when the resolved server uses none of its variables", () => {
    const variables = { version: { default: "v1" } }
    for (const [url, expected] of [
      ["./{version}/../v2", "http://host.test:8000/docs/v2"],
      ["/v1", "http://host.test:8000/v1"],
    ])
      expect(openapi("3.1.0", [{ url, variables }], DOCUMENT)).toEqual({
        vars: [{ base_url: expected! }],
        url: "$base_url/pets",
      })
  })

  it("resolves server templates by their default values", () => {
    const template = (url: string, defaults: Record<string, string>) =>
      openapi(
        "3.0.3",
        [
          {
            url,
            variables: Object.fromEntries(
              Object.entries(defaults).map(([key, value]) => [
                key,
                { default: value },
              ]),
            ),
          },
        ],
        DOCUMENT,
      ).url
    expect(template("/{version}", { version: "v1" })).toBe(
      "http://host.test:8000/$version/pets",
    )
    expect(template("{base}/v1", { base: "/api" })).toBe(
      "http://host.test:8000$base/v1/pets",
    )
    expect(template("//{host}/v1", { host: "api.test" })).toBe(
      "http://$host/v1/pets",
    )
    expect(template("{scheme}://api.test", { scheme: "https" })).toBe(
      "$scheme://api.test/pets",
    )
    expect(template("{server}/v1", { server: "https://api.test" })).toBe(
      "$server/v1/pets",
    )
  })

  it("fills in the Swagger host and scheme, keeping basePath and schemes", () => {
    const swagger = (fields: object, url?: string) =>
      swaggerImporter
        .import(
          JSON.stringify({ swagger: "2.0", paths: PATHS, ...fields }),
          url,
        )
        .environments.map(({ vars }) => vars.base_url)
    expect(swagger({}, DOCUMENT)).toEqual(["http://host.test:8000"])
    expect(swagger({ basePath: "/v1" }, DOCUMENT)).toEqual([
      "http://host.test:8000/v1",
    ])
    expect(swagger({ basePath: "/v1", schemes: ["https"] }, DOCUMENT)).toEqual([
      "https://host.test:8000/v1",
    ])
    expect(swagger({ host: "api.test", basePath: "/v1" }, DOCUMENT)).toEqual([
      "http://api.test/v1",
    ])
    expect(swagger({ host: "api.test", basePath: "/v1" })).toEqual([
      "https://api.test/v1",
    ])
    expect(swagger({ basePath: "/v1" })).toEqual([])
  })

  it("keeps the local file result", () => {
    expect(openapi("3.0.3")).toEqual({ vars: [], url: "/pets" })
    expect(openapi("3.1.0")).toEqual({
      vars: [{ base_url: "" }],
      url: "$base_url/pets",
    })
    expect(openapi("3.0.3", [{ url: "/v1" }])).toEqual({
      vars: [{ base_url: "/v1" }],
      url: "$base_url/pets",
    })
  })
})
