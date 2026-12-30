import { afterAll, beforeEach, describe, expect, it } from "bun:test"
import { existsSync } from "node:fs"
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createServer } from "../../src/app/serve"

// Never the settings of the person who runs the tests.
const config = await mkdtemp(join(tmpdir(), "noodle-config-"))
const { methods, close } = createServer(() => {}, config)

let hits = 0
let entered = Promise.withResolvers<void>()
const pets = {
  openapi: "3.0.3",
  info: { title: "Pets", version: "1" },
  paths: {
    "/pets": {
      get: { summary: "List pets", tags: ["pets"], responses: {} },
      trace: { responses: {} },
    },
  },
}
const http = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  async fetch(request) {
    hits++
    const { pathname } = new URL(request.url)
    if (pathname === "/pets.json") return Response.json(pets)
    if (pathname !== "/slow") return new Response("no", { status: 404 })
    entered.resolve()
    await new Promise((done) => request.signal.addEventListener("abort", done))
    return new Response()
  },
})
const link = `http://127.0.0.1:${http.port}`

let root: string
let dir: string
let nextId = 0
const preview = (
  change: Partial<Parameters<typeof methods.previewImport>[0]> = {},
  id = ++nextId,
) =>
  methods.previewImport(
    { source: join(root, "pets.json"), dir, into: "new", ...change },
    id,
  )
const paths = async () =>
  (await methods.settings()).collections.map(({ path }) => path)

beforeEach(async () => {
  if (root) await rm(root, { recursive: true, force: true })
  root = await mkdtemp(join(tmpdir(), "noodle-serve-transfer-"))
  dir = join(root, "shop")
  await mkdir(dir)
  await writeFile(join(dir, "settings.yml"), "schema_version: 2\n")
  await writeFile(
    join(dir, "login.yml"),
    "name: Log in\nmethod: GET\nurl: https://shop.test/login\n",
  )
  await writeFile(join(root, "pets.json"), JSON.stringify(pets))
  await writeFile(
    join(config, "config.yml"),
    `theme: nord\ncollections:\n  - ${JSON.stringify(dir)}\n`,
  )
  hits = 0
  entered = Promise.withResolvers()
})

afterAll(async () => {
  close()
  http.stop(true)
  await rm(config, { recursive: true, force: true })
  await rm(root, { recursive: true, force: true })
})

describe("noodle serve import", () => {
  it("shows an import, then writes it beside the open collection", async () => {
    const shown = await preview()
    expect(shown).toMatchObject({
      name: "Pets",
      format: "openapi",
      creates: "pets",
      folder: root,
      tree: [{ type: "folder", children: [{ name: "List pets" }] }],
      warnings: [{ path: ["TRACE /pets"], skipped: true }],
    })
    expect(shown.error).toBeUndefined()
    expect(existsSync(join(root, "pets"))).toBe(false)

    const { path } = await methods.writeImport({ plan: shown.plan })
    expect(path).toBe(join(root, "pets"))
    expect((await methods.open({ dir: path })).tree).toHaveLength(1)
    expect(await paths()).toEqual([dir, path])
    // Only once, and never over what is there.
    await expect(methods.writeImport({ plan: shown.plan })).rejects.toThrow(
      "out of date",
    )
    expect((await preview()).error).toContain("already exists")
  })

  it("adds an import to the open collection, but replaces nothing", async () => {
    const { plan } = await preview({ into: "current" })
    expect(await methods.writeImport({ plan })).toMatchObject({ path: dir })
    const { tree } = await methods.open({ dir })
    expect(tree.map(({ name }) => name).sort()).toEqual(["Log in", "pets"])
    expect(await paths()).toEqual([dir])
    const again = await preview({ into: "current" })
    expect(again.error).toContain("conflicts")
    await expect(methods.writeImport({ plan: again.plan })).rejects.toThrow()
  })

  it("activates the environment of a new collection when it is the only one", async () => {
    const importWith = async (title: string, servers: { url: string }[]) => {
      const source = join(root, `${title}.json`)
      const info = { title, version: "1" }
      await writeFile(source, JSON.stringify({ ...pets, info, servers }))
      const { plan } = await preview({ source })
      const { path, active } = await methods.writeImport({ plan })
      return [active, (await methods.open({ dir: path })).environment]
    }
    const one = { url: "https://one.test" }
    expect(await importWith("One", [one])).toEqual(["default", "default"])
    const [active, environment] = await importWith("Two", [
      one,
      { url: "https://two.test" },
    ])
    expect([active, environment ?? undefined]).toEqual([undefined, undefined])
  })

  it("downloads a link once while its target changes", async () => {
    const source = `${link}/pets.json`
    await preview({ source })
    const shown = await preview({ source, into: "current", again: true })
    expect(hits).toBe(1)
    await methods.writeImport({ plan: shown.plan })
    expect(hits).toBe(1)
    await preview({ source })
    expect(hits).toBe(2)
    await expect(preview({ source: `${link}/gone` })).rejects.toThrow(
      "HTTP 404",
    )
  })

  it("stops a download", async () => {
    const id = ++nextId
    const answer = preview({ source: `${link}/slow` }, id)
    await entered.promise
    await methods.cancel({ id })
    await expect(answer).rejects.toThrow()
  })

  it("refuses paths that depend on where noodle runs", async () => {
    await expect(preview({ source: "pets.json" })).rejects.toThrow("full path")
    await expect(preview({ folder: "here" })).rejects.toThrow("full path")
    await expect(preview({ folder: dir })).rejects.toThrow("outside")
  })
})

describe("noodle serve export", () => {
  it("exports both formats without replacing an earlier one", async () => {
    const folder = join(root, "exports")
    const target = { dir, format: "openapi", folder } as const
    expect(await methods.exportTarget(target)).toBe("shop.openapi.yml")
    const first = await methods.exportCollection(target)
    const text = await readFile(first.path, "utf8")
    expect(text).toContain("/login")
    expect(await methods.exportTarget(target)).toBe("shop-2.openapi.yml")
    const second = await methods.exportCollection(target)
    expect(second.path).toBe(join(folder, "shop-2.openapi.yml"))

    // Two at once never write the same file, and a dead link is not followed.
    await symlink(join(dir, "inside.yml"), join(folder, "shop-3.openapi.yml"))
    expect(await methods.exportTarget(target)).toBe("shop-4.openapi.yml")
    const both = await Promise.allSettled([
      methods.exportCollection(target),
      methods.exportCollection(target),
    ])
    expect(both.map(({ status }) => status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ])
    expect(existsSync(join(dir, "inside.yml"))).toBe(false)

    const postman = { ...target, format: "postman" } as const
    const { path } = await methods.exportCollection(postman)
    expect(path).toBe(join(folder, "shop-postman"))
    expect(await methods.exportTarget(postman)).toBe("shop-postman-2")
    const two = await Promise.allSettled([
      methods.exportCollection(postman),
      methods.exportCollection(postman),
    ])
    const paths = two.flatMap((result) =>
      result.status === "fulfilled" ? [result.value.path] : [],
    )
    expect(paths.length).toBeGreaterThan(0)
    expect(new Set(paths).size).toBe(paths.length)
    // Nor is an empty folder used.
    const empty = join(folder, await methods.exportTarget(postman))
    await mkdir(empty)
    expect((await methods.exportCollection(postman)).path).not.toBe(empty)
    await expect(
      methods.exportCollection({ ...target, folder: join(dir, "out") }),
    ).rejects.toThrow("outside")
  })
})

describe("noodle serve cURL", () => {
  it("creates a request from a command", async () => {
    const curl = `curl https://shop.test/pets -H 'Accept: text/plain' -d '{"a":1}'`
    const { id } = await methods.create({
      dir,
      folder: "",
      name: "Add a pet",
      curl,
    })
    expect((await methods.get({ dir, id })).request).toMatchObject({
      name: "Add a pet",
      method: "POST",
      url: "https://shop.test/pets",
    })
    await expect(
      methods.create({ dir, folder: "", name: "Bad", curl: "wget x" }),
    ).rejects.toThrow()
    expect(existsSync(join(dir, "bad.yml"))).toBe(false)
  })
})
