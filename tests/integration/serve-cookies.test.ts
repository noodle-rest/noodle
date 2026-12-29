import { afterAll, beforeEach, describe, expect, it } from "bun:test"
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createServer } from "../../src/app/serve"
import {
  setCookieJarStorageForTests,
  setCookieJarTimingForTests,
} from "../../src/cookies"
import { acquireFileLock } from "../../src/fileLock"
import { setSecretBackendForTests } from "../../src/secrets"

// Never the settings, the jars, or the keychain of the person who runs the tests.
const config = await mkdtemp(join(tmpdir(), "noodle-config-"))
const { methods, close } = createServer(() => {}, config)
const api = Bun.serve({
  port: 0,
  async fetch(request) {
    await duringSend?.()
    return new Response(request.headers.get("cookie") ?? "", {
      headers: { "set-cookie": "id=1; Path=/" },
    })
  },
})
/** What else happens before the server answers. */
let duringSend: (() => Promise<void>) | undefined

let root: string
let dir: string
let vault: Map<string, string>
let hasVault: boolean

const settings = () => readFile(join(dir, "settings.yml"), "utf8")
const names = async () =>
  (await methods.cookies({ dir })).cookies.map(({ name }) => name).sort()
const cookie = (name: string, change = {}) => ({
  name,
  value: "1",
  domain: "api.shop.test",
  path: "/",
  expires: null,
  secure: false,
  httpOnly: false,
  hostOnly: true,
  ...change,
})
const add = (name: string, change = {}) =>
  methods.saveCookie({ dir, cookie: cookie(name, change) })
const jarFile = async () => {
  const files = await readdir(join(config, "cookies"))
  return join(
    config,
    "cookies",
    files.find((name) => /\.json$/.test(name))!,
  )
}
const send = async () => {
  const { request } = await methods.get({ dir, id: "ping" })
  return methods.send({ dir, request }, 1)
}

beforeEach(async () => {
  if (root) await rm(root, { recursive: true, force: true })
  await rm(join(config, "cookies"), { recursive: true, force: true })
  root = await mkdtemp(join(tmpdir(), "noodle-serve-cookies-"))
  dir = join(root, "shop")
  await mkdir(dir)
  await writeFile(join(dir, "settings.yml"), "schema_version: 2\nname: Shop\n")
  await writeFile(
    join(dir, "ping.yml"),
    `name: Ping\nmethod: GET\nurl: ${api.url.href}\n`,
  )
  vault = new Map()
  hasVault = true
  duringSend = undefined
  setCookieJarStorageForTests({
    platform: "darwin",
    keyLockFile: join(root, "cookie-jar-key"),
  })
  const checkVault = () => {
    if (!hasVault) throw new Error("no keyring")
  }
  setSecretBackendForTests({
    async get({ name }) {
      checkVault()
      return vault.get(name) ?? null
    },
    async set({ name, value }) {
      checkVault()
      vault.set(name, value)
    },
    delete: async ({ name }) => vault.delete(name),
  })
})

afterAll(async () => {
  close()
  await api.stop(true)
  setCookieJarStorageForTests()
  setSecretBackendForTests(undefined)
  await rm(config, { recursive: true, force: true })
  await rm(root, { recursive: true, force: true })
})

describe("noodle serve cookies", () => {
  it("reads an unused jar without a change to the collection", async () => {
    const before = await settings()
    expect(await methods.cookies({ dir })).toMatchObject({
      state: "encrypted",
      cookies: [],
    })
    expect(await settings()).toBe(before)
  })

  it("adds, changes, and removes cookies", async () => {
    await add("session", { expires: "2099-12-30T14:25:00.000Z" })
    await add("theme")
    await add("theme", { domain: "localhost" })
    expect(await methods.cookies({ dir })).toMatchObject({
      state: "encrypted",
      cookies: [
        cookie("session", { expires: "2099-12-30T14:25:00.000Z" }),
        cookie("theme"),
        cookie("theme", { domain: "localhost" }),
      ],
    })
    // It moves instead of leaving a copy.
    await methods.saveCookie({
      dir,
      before: cookie("session"),
      cookie: cookie("sid", { path: "/v1" }),
    })
    expect(await names()).toEqual(["sid", "theme", "theme"])
    const target = { domain: "api.shop.test", path: "/v1", name: "sid" }
    await methods.removeCookies({ dir, target })
    await add("other")
    await methods.removeCookies({ dir, target: { domain: "api.shop.test" } })
    expect((await methods.cookies({ dir })).cookies).toMatchObject([
      { domain: "localhost" },
    ])
    await methods.removeCookies({ dir, target: "all" })
    expect(await names()).toEqual([])
  })

  it("keeps an edited cookie whose domain is only written in another way", async () => {
    await add("session")
    await methods.saveCookie({
      dir,
      before: cookie("session"),
      cookie: cookie("session", { domain: "API.Shop.test", value: "2" }),
    })
    expect((await methods.cookies({ dir })).cookies).toMatchObject([
      { name: "session", domain: "api.shop.test", value: "2" },
    ])
  })

  it("refuses a wrong cookie and leaves the old one as it was", async () => {
    await add("session")
    await expect(
      methods.saveCookie({
        dir,
        before: cookie("session"),
        cookie: cookie("session", { domain: "https://api.shop.test" }),
      }),
    ).rejects.toThrow("cookie domain must be a hostname")
    expect(await names()).toEqual(["session"])
  })

  it("changes nothing while the jar is off", async () => {
    await add("session")
    const enabled = (enabled: boolean) =>
      methods.changeCollection({ dir, change: { cookies: { enabled } } })
    await enabled(false)
    expect(await methods.cookies({ dir })).toMatchObject({
      state: "disabled",
      cookies: [],
    })
    await expect(methods.removeCookies({ dir, target: "all" })).rejects.toThrow(
      "The cookie jar is off",
    )
    await enabled(true)
    expect(await names()).toEqual(["session"])
  })

  it("says when the cookies are saved without encryption", async () => {
    hasVault = false
    await add("session")
    expect(await methods.cookies({ dir })).toMatchObject({
      state: "plaintext-warning",
      cookies: [{ name: "session" }],
    })
    expect((await send()).cookieProblem).toBe("unencrypted")
  })

  it("finds the cookies again after the settings lost their ID", async () => {
    await add("session")
    await writeFile(join(dir, "settings.yml"), "schema_version: 2\n")
    expect(await names()).toEqual(["session"])
  })

  it("resets only a jar that cannot be read, and keeps its file", async () => {
    await add("session")
    await methods.resetCookies({ dir })
    expect(await names()).toEqual(["session"])

    const file = await jarFile()
    await writeFile(file, "enc:v1:00:00:broken")
    expect(await methods.cookies({ dir })).toMatchObject({
      state: "unavailable",
      cookies: [],
    })
    await expect(add("other")).rejects.toThrow("could not be decrypted")
    expect(await readFile(file, "utf8")).toBe("enc:v1:00:00:broken")
    const { backupPath } = await methods.resetCookies({ dir })
    expect(await readFile(backupPath!, "utf8")).toBe("enc:v1:00:00:broken")
    expect(await methods.cookies({ dir })).toMatchObject({
      state: "encrypted",
      cookies: [],
    })
  })

  it("never resets a jar that another noodle is using", async () => {
    await add("session")
    const timing = { lockTimeoutMs: 20, minBackoffMs: 1, maxBackoffMs: 5 }
    setCookieJarTimingForTests(timing)
    const lock = await acquireFileLock(await jarFile(), timing)
    try {
      await expect(methods.resetCookies({ dir })).rejects.toThrow()
    } finally {
      await lock.release()
      setCookieJarTimingForTests()
    }
    expect(await names()).toEqual(["session"])
  })

  it("tells a send without the jar from one whose cookies are not saved", async () => {
    const before = Date.now()
    const first = await send()
    expect(first.response!.receivedAt).toBeGreaterThanOrEqual(before)
    expect(first.warnings).toEqual([])
    expect(first).not.toHaveProperty("cookieProblem")
    expect((await send()).response?.body).toBe("id=1")

    const breakJar = async () =>
      writeFile(await jarFile(), "enc:v1:00:00:broken")
    duringSend = breakJar
    const unsaved = await send()
    expect(unsaved.response?.body).toBe("id=1")
    expect(unsaved.cookieProblem).toBe("unsaved")

    duringSend = undefined
    const unread = await send()
    expect(unread.response?.body).toBe("")
    expect(unread.cookieProblem).toBe("unread")
  })
})
