import { afterAll, beforeEach, describe, expect, it } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { createServer } from "../../src/app/serve"
import { defaultOAuth2Auth } from "../../src/auth/defaults"
import type { Auth } from "../../src/schema"
import { setSecretBackendForTests, setStoredSecret } from "../../src/secrets"
import { LARGE_VALUE_LIMIT } from "../../src/ui/largeValue"

// Never the settings of the person who runs the tests.
const config = await mkdtemp(join(tmpdir(), "noodle-config-"))
const { methods, close } = createServer(() => {}, config)

let count = 0
let isRefused = false
/** What the provider repeats when it refuses. */
let description: string | undefined
/** Called when a request for a token arrives, which then never gets an answer. */
let onHeld: (() => void) | undefined
const provider = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  fetch() {
    if (onHeld) {
      onHeld()
      return new Promise<Response>(() => {})
    }
    if (isRefused)
      return Response.json(
        { error: "invalid_client", error_description: description },
        { status: 401 },
      )
    return Response.json({
      access_token: `token-${++count}`,
      expires_in: count === 1 ? 3600 : -1,
    })
  },
})

let root: string
let isLocked: boolean
const write = async (file: string, text: string) => {
  await mkdir(dirname(join(root, file)), { recursive: true })
  await writeFile(join(root, file), text)
}

beforeEach(async () => {
  if (root) await rm(root, { recursive: true, force: true })
  root = await mkdtemp(join(tmpdir(), "noodle-serve-tokens-"))
  count = 0
  isRefused = false
  description = undefined
  isLocked = false
  onHeld = undefined
  await write("settings.yml", "name: Shop\nschema_version: 2\n")
  await write(".environments/local.env", "client=shop\n")
  const vault = new Map<string, string>()
  setSecretBackendForTests({
    get: async ({ name }) => vault.get(name) ?? null,
    async set({ name, value }) {
      if (isLocked) throw new Error("vault is locked")
      vault.set(name, value)
    },
    delete: async ({ name }) => vault.delete(name),
  })
})
afterAll(async () => {
  close()
  provider.stop(true)
  setSecretBackendForTests(undefined)
  await rm(root, { recursive: true, force: true })
  await rm(config, { recursive: true, force: true })
})

const oauth = (): Auth => ({
  ...defaultOAuth2Auth(),
  grant_type: "client_credentials",
  access_token_url: `http://127.0.0.1:${provider.port}/token`,
  client_id: "$client",
  client_secret: "s3cret",
})
const owner = (auth = oauth(), id = "users/list") => ({
  dir: root,
  id,
  auth,
  environment: "local",
})

describe("the OAuth 2 token of an auth", () => {
  it("gets, shows, copies, and clears it", async () => {
    // Asking about it writes nothing, also not the ID that it is stored under.
    expect(await methods.tokenStatus(owner())).toEqual({ inBrowser: false })
    expect(await readFile(join(root, "settings.yml"), "utf8")).not.toContain(
      "collection_id",
    )
    await expect(methods.revealToken(owner())).rejects.toThrow("no OAuth 2")

    const before = Date.now()
    expect(await methods.fetchToken(owner(), 1)).toBeUndefined()
    const status = await methods.tokenStatus(owner())
    expect(status.token).toEqual({
      expiresAt: expect.any(Number),
      sessionOnly: false,
    })
    expect(status.token!.expiresAt).toBeGreaterThanOrEqual(before + 3_600_000)
    expect(JSON.stringify(status)).not.toContain("token-1")
    expect(await methods.revealToken(owner())).toBe("token-1")

    // Another one, although the first is still valid.
    await methods.fetchToken(owner(), 2)
    expect(await methods.revealToken(owner())).toBe("token-2")
    const { token } = await methods.tokenStatus(owner())
    expect(token!.expiresAt).toBeLessThanOrEqual(Date.now())

    await methods.clearToken(owner())
    expect((await methods.tokenStatus(owner())).token).toBeUndefined()
  })

  it("finds an inherited one, also from the collection", async () => {
    const { access_token_url } = oauth() as { access_token_url: string }
    await write(
      "users/folder.yml",
      `meta:\n  name: Users\nauth:\n  type: oauth2\n  grant_type: client_credentials\n  access_token_url: ${access_token_url}\n  client_id: $client\n  client_secret: s3cret\n`,
    )
    const inherit: Auth = { type: "inherit" }
    await methods.fetchToken(owner(inherit), 1)
    // The folder has the same one.
    expect(await methods.revealToken(owner(inherit))).toBe("token-1")
    await expect(methods.tokenStatus(owner(inherit, "ping"))).rejects.toThrow(
      "not OAuth 2.0",
    )
    // The same credentials have the same token, wherever they are.
    expect((await methods.tokenStatus(owner(oauth(), ""))).token).toBeDefined()
  })

  it("says why there is none, and when only this session has it", async () => {
    isRefused = true
    await expect(methods.fetchToken(owner(), 1)).rejects.toThrow(
      "invalid_client",
    )
    await expect(
      methods.fetchToken({ ...owner(), environment: undefined }, 2),
    ).rejects.toThrow('unresolved variable "client"')
    isRefused = false
    isLocked = true
    await methods.fetchToken(owner(), 3)
    expect((await methods.tokenStatus(owner())).token?.sessionOnly).toBe(true)
  })

  it("hides the secrets that an error repeats", async () => {
    isRefused = true
    description = "bad secret s3cret for sh0p-key"
    await write(".environments/local.env", "client=shop\n# @secret KEY\nKEY=\n")
    await setStoredSecret(root, "local", "KEY", "sh0p-key")
    const error = await methods.fetchToken(owner(), 1).catch((e) => e)
    expect(Bun.inspect(error)).toContain("bad secret [REDACTED] for [REDACTED]")
    expect(Bun.inspect(error)).not.toMatch(/s3cret|sh0p-key/)
  })

  it("adds no ID to the file for a status, and finds a token without it", async () => {
    // Reading a secret of the environment would add one.
    await write(".environments/local.env", "client=shop\n# @secret KEY\nKEY=\n")
    const settings = () => readFile(join(root, "settings.yml"), "utf8")
    const before = await settings()
    expect(await methods.tokenStatus(owner())).toEqual({ inBrowser: false })
    await expect(methods.revealToken(owner())).rejects.toThrow("no OAuth 2")
    expect(await settings()).toBe(before)

    for (const [index, isAsked] of [true, false].entries()) {
      await methods.fetchToken(owner(), index)
      // Such as after the change of the file was discarded in Git.
      await write("settings.yml", before)
      if (isAsked)
        expect((await methods.tokenStatus(owner())).token).toBeDefined()
      await methods.clearToken(owner())
      expect((await methods.tokenStatus(owner())).token).toBeUndefined()
    }
  })

  it("stops when it is cancelled", async () => {
    const { promise: held, resolve } = Promise.withResolvers<void>()
    onHeld = resolve
    const fetching = methods.fetchToken(owner(), 7)
    const ended = expect(fetching).rejects.toThrow()
    await held
    await methods.cancel({ id: 7 })
    await ended
    expect((await methods.tokenStatus(owner())).token).toBeUndefined()
  })
})

it("saves the bytes of a long base64 value, and the text of another", async () => {
  const bytes = Buffer.alloc(LARGE_VALUE_LIMIT, 7)
  const path = join(root, "value.bin")
  const value = `data:image/png;base64,${bytes.toString("base64")}`
  expect(await methods.saveValue({ value, path })).toEqual({ path })
  expect(await readFile(path)).toEqual(bytes)
  const text = "no base64 ".repeat(LARGE_VALUE_LIMIT / 5)
  await expect(methods.saveValue({ value: text, path })).rejects.toThrow()
  await methods.saveValue({ value: text, path, replace: true })
  expect(await readFile(path, "utf8")).toBe(text)
})

it("says which folders have scripts, without the scripts", async () => {
  await write(
    "settings.yml",
    'name: Shop\nschema_version: 2\nscripts:\n  pre: console.log("hidden")\n',
  )
  await write(
    "users/folder.yml",
    "meta:\n  name: Users\nscripts:\n  post: ./sign.js\ntests: test()\n",
  )
  await write("other/folder.yml", "meta:\n  name: Other\n")
  const { scripts } = await methods.open({ dir: root })
  expect(scripts).toEqual({
    "": { name: "", phases: ["pre"] },
    users: { name: "Users", phases: ["post", "tests"] },
  })
})

it("opens only a script of the collection in the editor", async () => {
  await expect(
    methods.openInEditor({ dir: root, path: "./gone.js" }),
  ).rejects.toThrow("./gone.js is missing")
  await expect(
    methods.openInEditor({ dir: root, path: "./../out.js" }),
  ).rejects.toThrow("missing, or cannot be read")
})
