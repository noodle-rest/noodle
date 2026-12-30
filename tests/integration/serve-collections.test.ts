import { afterAll, beforeEach, describe, expect, it } from "bun:test"
import { existsSync } from "node:fs"
import {
  mkdir,
  mkdtemp,
  chmod,
  readdir,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { createServer } from "../../src/app/serve"
import { lang } from "../../src/lang"
import type { Request } from "../../src/schema"

// Never the settings of the person who runs the tests.
const config = await mkdtemp(join(tmpdir(), "noodle-config-"))
const { methods, close } = createServer(() => {}, config)

const received: { path: string; key: string | null }[] = []
const http = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  fetch(request) {
    received.push({
      path: new URL(request.url).pathname,
      key: request.headers.get("x-key"),
    })
    return Response.json({})
  },
})
const url = `http://127.0.0.1:${http.port}`

let root: string
let dir: string
const write = async (file: string, text: string) => {
  await mkdir(dirname(join(dir, file)), { recursive: true })
  await writeFile(join(dir, file), text)
}
const read = (file: string) => readFile(join(dir, file), "utf8")
const request = (name: string) =>
  `name: ${name}\nmethod: GET\nurl: ${url}/${name}\n`
const paths = async () =>
  (await methods.settings()).collections.map(({ path }) => path)

beforeEach(async () => {
  if (root) await rm(root, { recursive: true, force: true })
  root = await mkdtemp(join(tmpdir(), "noodle-serve-collections-"))
  dir = join(root, "shop")
  await writeFile(join(config, "config.yml"), "theme: nord\ncollections: []\n")
  received.length = 0
})
afterAll(async () => {
  close()
  http.stop(true)
  await rm(root, { recursive: true, force: true })
  await rm(config, { recursive: true, force: true })
})

describe("creating and opening a collection", () => {
  it("creates one and adds it to the list", async () => {
    const folder = join(root, "new")
    const { path } = await methods.createCollection({ name: " pay ", folder })
    expect(path).toBe(join(folder, "pay"))
    expect(await paths()).toEqual([path])
    expect((await methods.open({ dir: path })).tree).toMatchObject([
      { id: "example" },
    ])
    for (const name of ["pay", "../out", ""])
      await expect(methods.createCollection({ name, folder })).rejects.toThrow()
    await expect(
      methods.createCollection({ name: "a", folder: "relative" }),
    ).rejects.toThrow("full path")
    expect(await readdir(root)).toEqual(["new"])
  })

  it("does not replace settings that it cannot read", async () => {
    await writeFile(join(config, "config.yml"), "collections: [")
    await expect(
      methods.createCollection({ name: "pay", folder: root }),
    ).rejects.toThrow("could not be added to the list")
    expect(await readFile(join(config, "config.yml"), "utf8")).toBe(
      "collections: [",
    )
  })

  it("opens a collection, but only shows another folder", async () => {
    await write("settings.yml", "schema_version: 2\n")
    expect(await methods.openFolder({ path: dir })).toEqual({ path: dir })
    // Again, it stays once in the list.
    await methods.openFolder({ path: `${dir}/` })
    expect(await paths()).toEqual([dir])

    dir = join(root, "api")
    await write("cards/list.yml", request("cards"))
    await write("deploy/service.yml", "kind: Service\n")
    const found = await methods.openFolder({ path: dir })
    expect(found.preview).toMatchObject({
      tree: [{ path: "cards", children: [{ id: "cards/list" }] }, {}],
      others: 1,
    })
    expect((await readdir(dir)).sort()).toEqual(["cards", "deploy"])
    expect(await paths()).not.toContain(dir)

    expect(await methods.initCollection({ path: dir })).toEqual({ path: dir })
    expect(await paths()).toContain(dir)
    expect(await read("cards/list.yml")).toBe(request("cards"))
    expect((await methods.open({ dir })).problems).toMatchObject([
      { file: "deploy/service.yml" },
    ])
    await expect(methods.initCollection({ path: dir })).rejects.toThrow(
      "already a collection",
    )
    await writeFile(join(root, "file"), "")
    for (const name of ["file", "none"])
      await expect(
        methods.openFolder({ path: join(root, name) }),
      ).rejects.toThrow("is not a folder")
  })
})

describe("files with a problem", () => {
  const BROKEN = "name: Refund\nmethod: PSOT\nurl: x\n"
  const send = (id: string, scripts?: Request["scripts"]) =>
    methods.send(
      {
        dir,
        request: {
          id,
          name: id,
          method: "GET",
          url: `${url}/${id}`,
          headers: {},
          params: [],
          timeout: 0,
          scripts,
        },
      },
      1,
    )

  beforeEach(async () => {
    await write(
      "settings.yml",
      "schema_version: 2\ncookies:\n  enabled: false\n",
    )
    await write("orders/refund.yml", BROKEN)
    await write("orders/list.yml", request("orders"))
    await write("users/folder.yml", "meta:\n  name: Users\nheadders: {}\n")
    await write("users/admin/list.yml", request("admins"))
    await write("ping.yml", request("ping"))
  })

  it("opens the rest of the collection", async () => {
    const { tree, problems } = await methods.open({ dir })
    expect(tree).toMatchObject([
      { path: "orders", children: [{ id: "orders/list" }] },
      { path: "users", children: [{ path: "users/admin" }] },
      { id: "ping" },
    ])
    expect(problems.map(({ file }) => file).sort()).toEqual([
      "orders/refund.yml",
      "users/folder.yml",
    ])
    await write("settings.yml", "enviroment: local\n")
    expect((await methods.open({ dir })).problems).toHaveLength(3)
  })

  it("does not upgrade the collection before all files can be read", async () => {
    await write("settings.yml", "name: Old\n")
    await methods.open({ dir })
    expect(await read("settings.yml")).toBe("name: Old\n")
    await write("orders/refund.yml", request("refund"))
    await write("users/folder.yml", "meta:\n  name: Users\n")
    await methods.open({ dir })
    expect(await read("settings.yml")).toContain("schema_version: 2")
  })

  it("sends only what needs none of them", async () => {
    expect((await send("ping")).status).toBe("done")
    expect((await send("orders/list")).status).toBe("done")
    received.length = 0
    await expect(send("users/admin/list")).rejects.toThrow(
      "users/folder.yml has a problem",
    )
    // A script cannot send it without the headers of its folder either.
    await send("ping", { pre: 'await noodle.runRequest("users/admin/list")' })
    expect(received).toEqual([])
    await write("settings.yml", "enviroment: local\n")
    await expect(send("ping")).rejects.toThrow("settings.yml has a problem")
    expect(received).toEqual([])
  })

  it("knows an upgraded collection by its settings, however they are written", async () => {
    for (const settings of ['"schema_version": 2\n', "{schema_version: 2}\n"]) {
      await write("settings.yml", settings)
      expect((await send("ping")).status).toBe("done")
    }
  })

  it("sends nothing of an old collection that is not upgraded yet", async () => {
    // Before its upgrade, this request has no auth instead of that of its folder.
    await write("settings.yml", "cookies:\n  enabled: false\n")
    await write("team/folder.yml", "headers:\n  x-key: secret\n")
    await write("team/list.yml", request("team"))
    await expect(send("team/list")).rejects.toThrow(/\.yml has a problem$/)
    expect(received).toEqual([])
  })

  it("opens and changes nothing else of an old collection before its upgrade", async () => {
    // A draft from before would later inherit the credentials of its folder.
    await write("settings.yml", "cookies:\n  enabled: false\n")
    await methods.removeYaml({ dir, file: "users/folder.yml" })
    await write("team/folder.yml", "auth:\n  type: bearer\n  token: secret\n")
    await write("team/list.yml", request("team"))
    const { blocker } = await methods.open({ dir })
    expect(blocker).toBe("orders/refund.yml")
    const draft = lang.parseRequest("team/list", request("team"))
    const folder = { path: "team", name: "Team", headers: {} }
    for (const call of [
      () => methods.get({ dir, id: "team/list" }),
      () => methods.save({ dir, request: draft }),
      () => methods.create({ dir, folder: "team", name: "new" }),
      () => methods.createFolder({ dir, parent: "", name: "new" }),
      () => methods.folder({ dir, path: "team" }),
      () =>
        methods.saveFolder({
          dir,
          folder: { ...folder, auth: { type: "none" } } as never,
        }),
      () =>
        methods.changeCollection({ dir, change: { auth: { type: "none" } } }),
    ])
      await expect(call()).rejects.toThrow("orders/refund.yml has a problem")
    expect(await read("team/list.yml")).toBe(request("team"))

    // The version of settings that cannot be read counts too.
    await write("settings.yml", "enviroment: local\n")
    expect((await methods.open({ dir })).blocker).toBe("settings.yml")
    await write("settings.yml", "schema_version: 2\nenviroment: local\n")
    expect((await methods.open({ dir })).blocker).toBeUndefined()
    await methods.get({ dir, id: "team/list" })

    await write("settings.yml", "cookies:\n  enabled: false\n")
    await methods.removeYaml({ dir, file: "orders/refund.yml" })
    expect((await methods.open({ dir })).blocker).toBeUndefined()
    const { request: list } = await methods.get({ dir, id: "team/list" })
    expect(list.auth).toEqual({ type: "none" })
  })

  it("keeps a text from before the upgrade without the auth of its folder", async () => {
    await write("settings.yml", "cookies:\n  enabled: false\n")
    await methods.removeYaml({ dir, file: "users/folder.yml" })
    await write("orders/folder.yml", "auth:\n  type: bearer\n  token: secret\n")
    const file = "orders/refund.yml"
    const text = BROKEN.replace("PSOT", "POST")
    const { version, old } = await methods.yamlFile({ dir, file })
    expect(old).toBe(true)
    await methods.saveYaml({ dir, file, text, version, old })
    expect(await read(file)).toBe(text)
    await methods.open({ dir })
    const upgraded = await read(file)
    expect(upgraded).toEndWith("auth:\n  type: none\n")
    expect((await methods.yamlFile({ dir, file })).old).toBe(false)

    // What was typed meanwhile, over the upgraded file.
    const saved = await methods.saveYaml({ dir, file, text, old })
    expect(await read(file)).toBe(upgraded)
    expect((await methods.yamlFile({ dir, file })).version).toBe(saved.version)
    const inherits = `${text}auth:\n  type: inherit\n`
    await methods.saveYaml({ dir, file, text: inherits, old })
    expect(await read(file)).toBe(inherits)
    await expect(
      methods.saveYaml({
        dir,
        file,
        text: '{name: a, method: GET, url: "https://a.test"}',
        old,
      }),
    ).rejects.toThrow('Add "auth" to orders/refund.yml')
    expect(await read(file)).toBe(inherits)
  })

  it("imports nothing into it", async () => {
    const source = join(root, "api.json")
    await writeFile(
      source,
      JSON.stringify({
        openapi: "3.0.0",
        info: { title: "Api", version: "1" },
        paths: { "/a": { get: { responses: {} } } },
      }),
    )
    await methods.removeYaml({ dir, file: "users/folder.yml" })
    await expect(
      methods.previewImport({ dir, source, into: "current" }, 3),
    ).rejects.toThrow("Fix orders/refund.yml before this import")
    await methods.previewImport({ dir, source, into: "new" }, 4)
  })

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(
    "sends nothing below a folder.yml without access",
    async () => {
      await write("orders/folder.yml", "auth:\n  type: none\n")
      await chmod(join(dir, "orders/folder.yml"), 0)
      await expect(send("orders/list")).rejects.toThrow(
        "orders/folder.yml has a problem",
      )
      expect(received).toEqual([])
    },
  )

  it("does not run a part of the collection", async () => {
    const run = methods.run(
      { dir, ids: ["ping"], failFast: false, delayMs: 0 },
      2,
    )
    const failure = await run.then(
      (result) => result.failure,
      (error: Error) => error.message,
    )
    expect(failure).toContain("orders/refund.yml")
    expect(received).toEqual([])
  })

  it("corrects a file and keeps its text", async () => {
    const file = "orders/refund.yml"
    const { text, version, problem } = await methods.yamlFile({ dir, file })
    expect(text).toBe(BROKEN)
    expect(problem).toStartWith('Line 2: invalid method "PSOT"')
    const fixed = `# mine\n${BROKEN.replace("PSOT", "POST")}`
    expect(await methods.yamlProblem({ file, text: fixed })).toBeUndefined()
    await expect(
      methods.saveYaml({ dir, file, text: "name: [", version }),
    ).rejects.toThrow()
    expect(await read(file)).toBe(BROKEN)
    const saved = await methods.saveYaml({ dir, file, text: fixed, version })
    expect(await read(file)).toBe(fixed)
    expect((await methods.yamlFile({ dir, file })).version).toBe(saved.version)
    await expect(
      methods.saveYaml({
        dir,
        file,
        text: BROKEN.replace("PSOT", "PUT"),
        version,
      }),
    ).rejects.toMatchObject({ code: "conflict" })
    expect(await read(file)).toBe(fixed)

    const settings = "settings.yml"
    expect(
      await methods.yamlProblem({
        file: settings,
        text: "name: a\nenviroment: b\n",
      }),
    ).toBe('Line 2: unknown key "enviroment"')
    await methods.saveYaml({ dir, file: settings, text: "name: a # b\n" })
    expect(await read(settings)).toBe("name: a # b\n")
  })

  it("deletes a file, but never the folder or the settings", async () => {
    await methods.removeYaml({ dir, file: "users/folder.yml" })
    await methods.removeYaml({ dir, file: "orders/refund.yml" })
    expect((await methods.open({ dir })).problems).toEqual([])
    expect(await read("users/admin/list.yml")).toBe(request("admins"))
    await expect(
      methods.removeYaml({ dir, file: "settings.yml" }),
    ).rejects.toThrow("cannot be deleted")
    await writeFile(join(root, "outside.yml"), "")
    await symlink(join(root, "outside.yml"), join(dir, "link.yml"))
    // Writing over these would create a file there.
    await symlink(join(root, "missing.yml"), join(dir, "missing.yml"))
    await symlink(root, join(dir, "linked"))
    for (const file of [
      "../outside.yml",
      join(root, "outside.yml"),
      ".environments/local.env",
      "folder.yml",
      "link.yml",
      "missing.yml",
      "linked/new/file.yml",
      ".noodle/ui-state.yml",
    ]) {
      await expect(methods.removeYaml({ dir, file })).rejects.toThrow()
      await expect(methods.yamlFile({ dir, file })).rejects.toThrow()
      await expect(
        methods.saveYaml({ dir, file, text: request("a") }),
      ).rejects.toThrow()
    }
    expect(existsSync(join(root, "missing.yml"))).toBe(false)
    expect(existsSync(join(root, "new"))).toBe(false)
    expect(existsSync(join(root, "outside.yml"))).toBe(true)
  })
})
