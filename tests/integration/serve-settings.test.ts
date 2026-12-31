import { afterAll, beforeEach, describe, expect, it } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import pkg from "../../package.json" with { type: "json" }
import { createServer } from "../../src/app/serve"
import { setSecretBackendForTests } from "../../src/secrets"
import { transport } from "../../src/requests/httpTransport"

// Never the settings of the person who runs the tests.
const config = await mkdtemp(join(tmpdir(), "noodle-config-"))
const { methods, close } = createServer(() => {}, config)

let root: string
let dir: string
let vault: Map<string, string>
let isLocked: boolean

const read = (file: string) => readFile(join(dir, file), "utf8")
const readConfig = (file = "config.yml") => readFile(join(config, file), "utf8")
const change = (
  change: Parameters<typeof methods.changeCollection>[0]["change"],
) => methods.changeCollection({ dir, change })

beforeEach(async () => {
  if (root) await rm(root, { recursive: true, force: true })
  root = await mkdtemp(join(tmpdir(), "noodle-serve-settings-"))
  dir = join(root, "shop")
  await mkdir(dir)
  await rm(join(config, "keybinds.yml"), { force: true })
  await writeFile(
    join(dir, "settings.yml"),
    "schema_version: 2\nname: Shop\nenvironment: local\n",
  )
  await writeFile(
    join(dir, "login.yml"),
    "name: Log in\nmethod: GET\nurl: /login\n",
  )
  await writeFile(
    join(config, "config.yml"),
    `theme: nord\ncollections:\n  - ${JSON.stringify(dir)}\n`,
  )
  vault = new Map()
  isLocked = false
  setSecretBackendForTests({
    async get({ name }) {
      if (isLocked) throw new Error("vault is locked")
      return vault.get(name) ?? null
    },
    async set({ name, value }) {
      if (isLocked) throw new Error("vault is locked")
      vault.set(name, value)
    },
    delete: async ({ name }) => vault.delete(name),
  })
})

afterAll(async () => {
  close()
  setSecretBackendForTests(undefined)
  await rm(config, { recursive: true, force: true })
  await rm(root, { recursive: true, force: true })
})

const PROXY = { mode: "custom" as const, url: "http://proxy:8080" }

describe("noodle serve settings", () => {
  it("changes only what it names, also at the same time", async () => {
    await Promise.all([
      change({ description: "A shop" }),
      change({ timelineMaxEntries: 5, cookies: { enabled: false } }),
      change({ hooks: { setup: "login" } }),
      change({ auth: { type: "bearer", token: "$token" } }),
      change({ tls: { verify: false } }),
      change({ tls: { caBundle: "ca.pem" } }),
    ])
    expect(await methods.collectionSettings({ dir })).toMatchObject({
      name: "Shop",
      environment: "local",
      description: "A shop",
      timelineMaxEntries: 5,
      cookies: { enabled: false },
      hooks: { setup: "login" },
      auth: { type: "bearer", token: "$token" },
      tls: { verify: false, caBundle: "ca.pem" },
    })
    await change({ name: null, timelineMaxEntries: null, auth: null })
    await change({ tls: { caBundle: "" } })
    const text = await read("settings.yml")
    expect(text).not.toMatch(/^(name|timeline_max_entries|auth)|ca_bundle/m)
    expect(text).toContain("verify: false")
    await expect(change({ hooks: { setup: "gone" } })).rejects.toThrow()
    expect(await read("settings.yml")).toBe(text)
  })

  it("keeps the login of a proxy in the vault", async () => {
    for (const scope of [undefined, dir]) {
      const setProxy = (proxy: typeof PROXY | { mode: "off" }) =>
        scope ? change({ proxy }) : methods.configure({ proxy })
      const file = () => (scope ? read("settings.yml") : readConfig())
      const login = (values: { username?: string; password?: string }) =>
        methods.saveProxyLogin({ dir: scope, ...values })
      const hasPassword = async () =>
        (scope
          ? await methods.collectionSettings({ dir })
          : await methods.appSettings()
        ).hasPassword

      await expect(login({ username: "user-ada" })).rejects.toThrow("proxy URL")
      await setProxy(PROXY)
      await expect(login({ password: "pass" })).rejects.toThrow("username")
      await login({ username: "user-ada" })
      expect(await hasPassword()).toBe(false)
      await login({ password: "pass" })
      expect(await hasPassword()).toBe(true)
      // Another URL keeps the login, and a failed change keeps everything.
      await setProxy({ ...PROXY, url: "http://other:8080" })
      isLocked = true
      await expect(login({ username: "bob" })).rejects.toThrow()
      isLocked = false
      expect([...vault.values()].toSorted()).toEqual(["pass", "user-ada"])
      expect(await file()).toContain("auth: true")
      expect(await file()).toContain("http://other:8080")
      expect(await file()).not.toMatch(/user-ada|pass/)

      await login({ password: "" })
      expect([...vault.values()]).toEqual(["user-ada"])
      await methods.removeProxyLogin({ dir: scope })
      expect(vault.size).toBe(0)
      await login({ username: "user-ada", password: "pass" })
      await setProxy({ mode: "off" })
      expect(vault.size).toBe(0)
      expect(await file()).toMatch(/proxy:\n\s+mode: 'off'\n/)
    }
  })

  it("chooses what to change in the vault from what is saved by then", async () => {
    await change({ proxy: PROXY })
    // Either can be first; without the proxy, the login is refused.
    await Promise.allSettled([
      methods.saveProxyLogin({ dir, username: "user-ada", password: "pass" }),
      change({ proxy: { mode: "off" } }),
    ])
    expect(vault.size).toBe(0)
    expect(await read("settings.yml")).not.toContain("auth: true")
  })

  it("keeps passphrases in the vault, as long as their certificate", async () => {
    const one = { host: "one.test", certFile: "a.pem", keyFile: "a.key" }
    const two = { ...one, host: "two.test", keyFile: "" }
    const change = (
      params: Omit<Parameters<typeof methods.changeCertificate>[0], "dir">,
    ) => methods.changeCertificate({ dir, ...params })
    const certificates = async () =>
      (await methods.collectionSettings({ dir })).tls!.clientCertificates!
    const wrong = { ...one, host: "https://one.test/" }
    await expect(change({ change: wrong })).rejects.toThrow("only a host name")
    const first = (await change({ change: one }))!
    // It cannot be used without its key.
    const second = (await change({ change: two }))!
    expect([first.enabled, second.enabled]).toEqual([undefined, false])

    const withSecret = await change({
      shown: first,
      change: {},
      passphrase: "secret",
    })
    await change({ shown: second, change: {}, passphrase: "other" })
    expect([...vault.values()]).toEqual(["secret", "other"])
    expect(await read("settings.yml")).not.toMatch(/secret$|other/m)
    // A late change never reaches the one that took its place.
    await change({ shown: withSecret, change: null })
    for (const late of [null, { enabled: false }])
      await expect(change({ shown: withSecret, change: late })).rejects.toThrow(
        "on disk",
      )
    expect([...vault.values()]).toEqual(["other"])
    const [left] = await certificates()
    expect(left!.host).toBe("two.test")
    await change({ shown: left, change: {}, passphrase: "" })
    expect((await certificates())[0]!.secretId).toBeUndefined()
    expect(vault.size).toBe(0)
  })

  it("changes the one of two equal certificates that it means", async () => {
    const certificate = { host: "a.test", certFile: "a", keyFile: "b" }
    await change({
      tls: { clientCertificates: [certificate, certificate] },
    } as never)
    const shown = (await methods.collectionSettings({ dir })).tls!
      .clientCertificates![1]!
    await methods.changeCertificate({
      dir,
      shown,
      place: 1,
      change: { host: "b.test" },
    })
    const { tls } = await methods.collectionSettings({ dir })
    expect(tls!.clientCertificates!.map(({ host }) => host)).toEqual([
      "a.test",
      "b.test",
    ])
  })

  it("returns no other certificate for one that loses its last text", async () => {
    const empty = { certFile: "", keyFile: "" }
    const add = (host: string) =>
      methods.changeCertificate({ dir, change: { ...empty, host } })
    const shown = await add("a.test")
    await add("b.test")
    const change = { host: "" }
    expect(
      await methods.changeCertificate({ dir, shown, change }),
    ).toBeUndefined()
    const { tls } = await methods.collectionSettings({ dir })
    expect(tls!.clientCertificates!.map(({ host }) => host)).toEqual(["b.test"])
  })

  it("sends through the proxy of its own settings", async () => {
    using proxy = Bun.serve({ port: 0, fetch: () => new Response("proxied") })
    await methods.configure({
      proxy: { mode: "custom", url: `http://127.0.0.1:${proxy.port}` },
    })
    const { request } = await methods.get({ dir, id: "login" })
    const url = "http://noodle.invalid/"
    const params = { dir, request: { ...request, url } }
    const { response } = await methods.send(params, 1)
    expect(response?.body).toBe("proxied")
  })

  it("saves and warns when a script cannot be formatted", async () => {
    const other = createServer(() => {}, config)
    other.close() // Also the service that formats.
    await methods.configure({ format_on_save: true })
    const scripts = { pre: "const a=1" }
    const { request, version } = await methods.get({ dir, id: "login" })
    const warning = expect.stringContaining("could not be formatted")
    expect(
      await other.methods.changeCollection({ dir, change: { scripts } }),
    ).toEqual({ warning })
    expect(
      await other.methods.save({
        dir,
        version,
        request: { ...request, scripts },
      }),
    ).toMatchObject({ warning, request: { scripts } })
    expect(await read("settings.yml")).toContain("const a=1")
  })

  it("changes a certificate beside one with a host that is not valid", async () => {
    await writeFile(
      join(dir, "settings.yml"),
      "schema_version: 2\ntls:\n  client_certificates:\n    - host: https://x.test/\n      cert_file: a\n      key_file: b\n      enabled: false\n    - host: y.test\n      cert_file: a\n      key_file: b\n",
    )
    const { tls } = await methods.collectionSettings({ dir })
    const shown = tls!.clientCertificates![1]!
    const saved = await methods.changeCertificate({
      dir,
      shown,
      change: { enabled: false },
    })
    expect(saved).toEqual({ ...shown, enabled: false })
    const change = async (change: { port?: number | null }) =>
      (await methods.changeCertificate({ dir, shown: await last(), change }))
        ?.port
    const last = async () =>
      (await methods.collectionSettings({ dir })).tls!.clientCertificates![1]!
    expect(await change({ port: 8443 })).toBe(8443)
    expect(await change({})).toBe(8443)
    expect(await change({ port: null })).toBeUndefined()
  })

  it("gives a new login no old password, and opens without the vault", async () => {
    await methods.configure({ proxy: PROXY })
    await methods.saveProxyLogin({ username: "user-ada", password: "pass" })
    isLocked = true
    expect(await methods.appSettings()).toMatchObject({
      hasPassword: false,
      vaultError: expect.any(String),
    })
    isLocked = false
    // The file loses the login, but the vault does not.
    const text = await readConfig()
    await writeFile(
      join(config, "config.yml"),
      text.replace(/\n\s+auth: true/, ""),
    )
    await methods.saveProxyLogin({ username: "bob" })
    expect([...vault.values()]).toEqual(["bob"])
    // Changes at the same time never mix two logins, or keep one without a proxy.
    await Promise.all([
      methods.saveProxyLogin({ username: "one", password: "first" }),
      methods.saveProxyLogin({ username: "two", password: "second" }),
    ])
    expect([...vault.values()].sort()).toEqual(["second", "two"])
    await Promise.all([
      methods.saveProxyLogin({ username: "one", password: "first" }),
      methods.configure({ proxy: { mode: "off" } }),
    ])
    expect(vault.size).toBe(0)
  })

  it("changes and resets a key of both apps", async () => {
    const save = (name: string, key?: string) =>
      methods.saveKeybind({ name: name as "layout_toggle", key })
    await save("layout_toggle", "f7")
    expect((await methods.settings()).keybinds).toEqual({ layout_toggle: "f7" })
    await expect(save("theme_picker", "f7")).rejects.toThrow("Already used by")
    for (const key of ["ctrl+c", "escape", "shift+ctrl+x", "", "nope"])
      await expect(save("theme_picker", key)).rejects.toThrow("cannot be used")
    await expect(save("request_send", "f9")).rejects.toThrow("cannot be")
    await expect(save("toString", "f9")).rejects.toThrow("cannot be")
    // Its default key belongs to another action for now.
    await save("theme_picker", "ctrl+l")
    await expect(save("layout_toggle")).rejects.toThrow("Already used by")
    await save("theme_picker")
    await save("layout_toggle")
    expect((await methods.settings()).keybinds).toEqual({})
    await expect(save("script_complete", "space")).rejects.toThrow("needs Ctrl")
    await Promise.all([save("layout_toggle", "f7"), save("theme_picker", "f8")])
    const both = { layout_toggle: "f7", theme_picker: "f8" }
    expect((await methods.settings()).keybinds).toEqual(both)
    await Promise.all([save("layout_toggle"), save("theme_picker")])
    // A file with a mistake would lose its other keys.
    await writeFile(join(config, "keybinds.yml"), "nope: f7\n")
    await expect(save("layout_toggle", "f7")).rejects.toThrow("nope")
    expect(await readConfig("keybinds.yml")).toBe("nope: f7\n")
  })

  it("adds, moves, and takes out collections", async () => {
    const blog = join(root, "blog")
    await expect(methods.registerCollection({ path: blog })).rejects.toThrow()
    await mkdir(blog)
    await writeFile(join(blog, "settings.yml"), "schema_version: 2\n")
    await methods.registerCollection({ path: blog })
    const paths = async () =>
      (await methods.settings()).collections.map(({ path }) => path)
    expect(await paths()).toEqual([dir, blog])
    await methods.moveCollection({ path: blog, by: -1 })
    expect(await paths()).toEqual([blog, dir])
    await methods.moveCollection({ path: blog, by: "out" })
    expect(await paths()).toEqual([dir])
    expect(await readConfig()).toContain("theme: nord")
    await expect(methods.moveCollection({ path: blog, by: 1 })).rejects.toThrow(
      "no longer in the list",
    )
  })

  it("formats what it saves only when the settings ask for it", async () => {
    const save = async () => {
      const { request, version } = await methods.get({ dir, id: "login" })
      const saved = await methods.save({
        dir,
        version,
        request: {
          ...request,
          bodyType: "json",
          body: '{"a":$random.int(1,2)}',
          scripts: { pre: "const a=1" },
        },
      })
      return [saved.request.body, saved.request.scripts?.pre]
    }
    expect(await save()).toEqual(['{"a":$random.int(1,2)}', "const a=1"])
    await methods.configure({ format_on_save: true, confirm_undo_all: false })
    expect(await save()).toEqual([
      '{\n  "a": $random.int(1,2)\n}',
      "const a = 1;",
    ])
    await change({ scripts: { pre: "const b=1" } })
    expect(await read("settings.yml")).toContain("const b = 1;")
    expect(await methods.settings()).toMatchObject({
      theme: "nord",
      confirm_undo_all: false,
      format_on_save: true,
    })
  })

  it("finds the post about this version only once it is there", async () => {
    const { fetch } = transport
    const asked: string[] = []
    try {
      for (const status of [200, 404]) {
        transport.fetch = async (url, init) => {
          asked.push(`${init?.method} ${url}`)
          return new Response(null, { status })
        }
        expect(await methods.hasNews()).toBe(status === 200)
      }
    } finally {
      transport.fetch = fetch
    }
    const post = `noodle-${pkg.version.replaceAll(".", "-")}`
    expect(asked[0]).toBe(`HEAD https://noodlerest.dev/blog/${post}/`)
  })
})
