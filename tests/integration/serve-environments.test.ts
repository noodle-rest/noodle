import { afterEach, beforeEach, describe, expect, it } from "bun:test"
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createServer, type EnvironmentFile } from "../../src/app/serve"
import { env } from "../../src/env"
import {
  environmentDraft,
  saveEnvironmentDraft,
  type EnvDraft,
} from "../../src/env/edit"
import {
  getStoredSecret,
  setSecretBackendForTests,
  setStoredSecret,
} from "../../src/secrets"

const { methods } = createServer(() => {})

let dir: string
let vault: Map<string, string>
let failing: "set" | "delete" | undefined
let onRead: (() => unknown) | undefined

const file = (name: string) =>
  readFile(join(dir, ".environments", `${name}.env`), "utf8")
const settings = () => readFile(join(dir, "settings.yml"), "utf8")
const open = (name = "local") => methods.environment({ dir, name })
const save = (
  opened: EnvironmentFile,
  change: (draft: EnvironmentFile) => void,
  version: string | undefined = opened.version,
) => {
  const draft = structuredClone(opened)
  change(draft)
  return methods.saveEnvironment({ dir, name: opened.name, draft, version })
}
const row = (draft: EnvironmentFile, name: string) =>
  draft.rows.find((it) => it.name === name)!

beforeEach(async () => {
  vault = new Map()
  failing = undefined
  onRead = undefined
  setSecretBackendForTests({
    async get({ name }) {
      await onRead?.()
      return vault.get(name) ?? null
    },
    async set({ name, value }) {
      if (failing === "set") throw new Error("vault is locked")
      vault.set(name, value)
    },
    async delete({ name }) {
      if (failing === "delete") throw new Error("vault is locked")
      return vault.delete(name)
    },
  })
  dir = await mkdtemp(join(tmpdir(), "noodle-serve-environments-"))
  await mkdir(join(dir, ".environments"))
  await writeFile(
    join(dir, "settings.yml"),
    "schema_version: 2\nenvironment: local\n",
  )
  await writeFile(
    join(dir, ".environments", "local.env"),
    "_color=success\nbase_url=http://localhost\n# old=1\n# @secret token\ntoken=\n# @secret absent\nabsent=\n# @secret paused\n# paused=\n",
  )
  await writeFile(
    join(dir, ".environments", "zeta.env"),
    "base_url=https://zeta\n",
  )
  await setStoredSecret(dir, "local", "token", "stored-token")
  await setStoredSecret(dir, "local", "paused", "paused-token")
})

afterEach(async () => {
  setSecretBackendForTests(undefined)
  await rm(dir, { recursive: true, force: true })
})

describe("noodle serve environments", () => {
  it("reads rows without secret values and reveals one on request", async () => {
    const opened = await open()
    expect(opened).toMatchObject({ name: "local", color: "success" })
    const rows = opened.rows.map(({ name, value, enabled, type, status }) =>
      [name, value, enabled, type, status].join(" "),
    )
    expect(rows.toSorted()).toEqual([
      "absent  true secret missing",
      "base_url http://localhost true text ",
      "old 1 false text ",
      "paused  false secret disabled",
      "token  true secret keychain",
    ])
    expect(JSON.stringify(opened)).not.toContain("stored-token")

    const reveal = (secret: string) =>
      methods.revealSecret({ dir, name: "local", secret })
    expect(await reveal("token")).toBe("stored-token")
    await expect(reveal("absent")).rejects.toThrow(
      '"absent" has no stored value',
    )
    await expect(reveal("base_url")).rejects.toThrow("has no stored value")
  })

  it("saves variables and keeps the secrets that were not touched", async () => {
    const saved = await save(await open(), (draft) => {
      row(draft, "base_url").value = "http://changed"
      row(draft, "absent").value = "now-set"
      draft.color = undefined
      draft.rows.push({
        name: " added ",
        value: "2",
        enabled: true,
        type: "text",
      })
    })
    expect(row(saved, "absent")).toMatchObject({
      value: "",
      status: "keychain",
    })
    expect(await getStoredSecret(dir, "local", "token")).toBe("stored-token")
    expect(await getStoredSecret(dir, "local", "absent")).toBe("now-set")
    const text = await file("local")
    expect(text).toContain("base_url=http://changed\nadded=2\n")
    expect(text).not.toMatch(/_color|now-set|stored-token/)
  })

  it("moves values between the file and the vault", async () => {
    await save(await open(), (draft) => {
      Object.assign(row(draft, "base_url"), { type: "secret" })
      Object.assign(row(draft, "token"), { type: "text" })
    })
    expect(await file("local")).toContain("token=stored-token\n")
    expect(await file("local")).toContain("# @secret base_url\nbase_url=\n")
    expect(await getStoredSecret(dir, "local", "token")).toBeNull()
    expect(await getStoredSecret(dir, "local", "base_url")).toBe(
      "http://localhost",
    )
  })

  it("renames the active environment with all of its secrets", async () => {
    await save(await open(), (draft) => {
      draft.name = "dev"
    })
    await expect(file("local")).rejects.toThrow("ENOENT")
    expect(await settings()).toContain("environment: dev\n")
    expect(await getStoredSecret(dir, "dev", "token")).toBe("stored-token")
    // Off, so it was never read.
    expect(await getStoredSecret(dir, "dev", "paused")).toBe("paused-token")
    expect(await getStoredSecret(dir, "local", "token")).toBeNull()
  })

  it("keeps the values of secrets that take each other's name", async () => {
    await save(await open(), (draft) => {
      draft.rows = [
        row(draft, "token"),
        { name: "absent", value: "again", enabled: true, type: "secret" },
      ]
      row(draft, "token").name = "paused"
    })
    expect(await getStoredSecret(dir, "local", "paused")).toBe("stored-token")
    expect(await getStoredSecret(dir, "local", "absent")).toBe("again")
    expect(await getStoredSecret(dir, "local", "token")).toBeNull()
  })

  it("moves secrets that are off before another one takes their name", async () => {
    await save(await open(), (draft) => {
      row(draft, "token").enabled = false
    })
    await save(await open(), (draft) => {
      const [token, paused] = [row(draft, "token"), row(draft, "paused")]
      token.name = "paused"
      paused.name = "token"
    })
    expect(await getStoredSecret(dir, "local", "paused")).toBe("stored-token")
    expect(await getStoredSecret(dir, "local", "token")).toBe("paused-token")
    await save(await open(), (draft) => {
      const [token, paused] = [row(draft, "token"), row(draft, "paused")]
      paused.name = "absent"
      token.name = "paused"
      draft.rows = [paused, token]
    })
    expect(await getStoredSecret(dir, "local", "absent")).toBe("stored-token")
    expect(await getStoredSecret(dir, "local", "paused")).toBe("paused-token")
    expect(await getStoredSecret(dir, "local", "token")).toBeNull()
  })

  it("keeps a secret through more saves of one draft", async () => {
    const environments = join(dir, ".environments")
    let { draft, original } = environmentDraft(
      await env.loadEnvironment(environments, "local"),
    )
    const next = async (change: Partial<EnvDraft>, enabled?: boolean) => {
      const varRows = draft.varRows.map((it) =>
        it.key === "paused" && enabled !== undefined
          ? {
              ...it,
              enabled,
              secretStatus: enabled
                ? ("missing" as const)
                : ("disabled" as const),
            }
          : { ...it },
      )
      const edited = { ...draft, varRows, ...change }
      ;({ draft, original } = await saveEnvironmentDraft(
        environments,
        edited,
        original,
      ))
    }
    await next({}, true)
    await next({ name: "dev" })
    expect(await getStoredSecret(dir, "dev", "paused")).toBe("paused-token")
    await next({ color: "info" })
    await next({}, false)
    await next({ name: "qa" }, true)
    await next({ color: "error" })
    expect(await getStoredSecret(dir, "qa", "paused")).toBe("paused-token")
  })

  it("keeps the new value of a secret that is turned on and renamed", async () => {
    const environments = join(dir, ".environments")
    const first = environmentDraft(
      await env.loadEnvironment(environments, "local"),
    )
    const varRows = first.draft.varRows.map((it) =>
      it.key === "paused"
        ? {
            ...it,
            key: "resumed",
            value: "new-token",
            enabled: true,
            secretStatus: "missing" as const,
            valueChanged: true,
          }
        : it,
    )
    const saved = await saveEnvironmentDraft(
      environments,
      { ...first.draft, varRows },
      first.original,
    )
    const value = (rows: EnvDraft["varRows"]) =>
      rows.find((it) => it.key === "resumed")?.value
    expect(value(saved.draft.varRows)).toBe("new-token")
    await saveEnvironmentDraft(
      environments,
      { ...saved.draft, color: "info" },
      saved.original,
    )
    expect(await getStoredSecret(dir, "local", "resumed")).toBe("new-token")
    expect(await getStoredSecret(dir, "local", "paused")).toBeNull()
  })

  it("changes nothing when a save cannot finish", async () => {
    const opened = await open()
    const before = [await file("local"), JSON.stringify([...vault])]
    const refuse = async (
      reason: string,
      change: (draft: EnvironmentFile) => void,
    ) => {
      await expect(save(opened, change)).rejects.toThrow(reason)
      await save(opened, change).catch(() => {})
      expect([await file("local"), JSON.stringify([...vault])]).toEqual(before)
    }
    await refuse('An environment named "zeta" already exists', (draft) => {
      draft.name = "zeta"
    })
    await refuse("Environment name is required", (draft) => {
      draft.name = " "
    })
    await refuse("Enter a name for each variable", (draft) => {
      row(draft, "token").name = " "
    })
    await refuse('Duplicate variable "token"', (draft) => {
      row(draft, "base_url").name = "token"
    })
    await refuse('Invalid variable name "a b"', (draft) => {
      row(draft, "base_url").name = "a b"
    })
    await refuse('Secret "new" must not be empty', (draft) => {
      row(draft, "token").value = "replaced"
      draft.rows.push({ name: "new", value: "", enabled: true, type: "secret" })
    })
    failing = "delete"
    await refuse("vault is locked", (draft) => {
      draft.rows = draft.rows.filter(({ name }) => name !== "token")
    })
  })

  it("refuses to replace a change on disk unless asked to", async () => {
    const opened = await open()
    await writeFile(
      join(dir, ".environments", "local.env"),
      "base_url=http://elsewhere\n",
    )
    const change = (draft: EnvironmentFile) => {
      draft.rows = [row(draft, "base_url")]
    }
    await expect(save(opened, change)).rejects.toMatchObject({
      code: "conflict",
    })
    change(opened)
    await methods.saveEnvironment({ dir, name: "local", draft: opened })
    expect(await file("local")).toBe(
      "_color=success\nbase_url=http://localhost\n",
    )
  })

  it("never writes a secret to the file when the app saw a text", async () => {
    await writeFile(join(dir, ".environments", "local.env"), "api_key=\n")
    const opened = await open()
    await writeFile(
      join(dir, ".environments", "local.env"),
      "# @secret api_key\napi_key=\n",
    )
    await setStoredSecret(dir, "local", "api_key", "sk-live")
    await methods.saveEnvironment({ dir, name: "local", draft: opened })
    expect(await file("local")).toBe("api_key=\n")
  })

  it("notices a change on disk while the vault answers", async () => {
    onRead = async () => {
      onRead = undefined
      await writeFile(
        join(dir, ".environments", "local.env"),
        "base_url=http://elsewhere\n",
      )
    }
    const opened = await open()
    await expect(save(opened, () => {})).rejects.toMatchObject({
      code: "conflict",
    })
    expect(await file("local")).toBe("base_url=http://elsewhere\n")
  })

  it("reports a save as done when the vault cannot be read after it", async () => {
    await writeFile(
      join(dir, ".environments", "local.env"),
      "# @secret paused\n# paused=\n",
    )
    const opened = await open()
    onRead = () => {
      throw new Error("vault is locked")
    }
    const saved = await save(opened, (draft) => {
      row(draft, "paused").enabled = true
    })
    expect(saved.warning).toContain("stored secrets could not be read")
    expect(await file("local")).toContain("\npaused=")
    onRead = undefined
    expect(saved.version).toBe((await open()).version)
  })

  it("writes a draft again after its file disappeared", async () => {
    const opened = await open("zeta")
    await rm(join(dir, ".environments", "zeta.env"))
    const change = (draft: EnvironmentFile) => {
      row(draft, "base_url").value = "https://kept"
    }
    await expect(save(opened, change)).rejects.toMatchObject({
      code: "conflict",
    })
    const draft = structuredClone(opened)
    change(draft)
    await methods.saveEnvironment({ dir, name: "zeta", draft })
    expect(await file("zeta")).toContain("base_url=https://kept")
  })

  it("prefers the process environment over the stored value", async () => {
    process.env.NOODLE_TEST_TOKEN = "from-process"
    try {
      const { draft, original } = environmentDraft(
        await env.loadEnvironment(join(dir, ".environments"), "local"),
      )
      const paused = draft.varRows.find(({ key }) => key === "paused")!
      paused.enabled = true
      paused.secretStatus = "missing"
      paused.key = "NOODLE_TEST_TOKEN"
      const next = await saveEnvironmentDraft(
        join(dir, ".environments"),
        draft,
        original,
      )
      expect(
        next.draft.varRows.find(({ key }) => key === "NOODLE_TEST_TOKEN"),
      ).toMatchObject({ secretStatus: "process", value: "from-process" })
      const stored = (name: string) =>
        getStoredSecret(dir, name, "NOODLE_TEST_TOKEN")
      expect(await stored("local")).toBe("paused-token")

      // Also when another row takes its place.
      const opened = await open()
      await save(opened, (draft) => {
        const old = row(draft, "NOODLE_TEST_TOKEN")
        old.origin = old.status = undefined
      })
      expect(await stored("local")).toBe("paused-token")

      // A copy keeps working without the process variable.
      await methods.cloneEnvironment({
        dir,
        source: "local",
        name: "copy",
        copySecrets: true,
      })
      expect(await stored("copy")).toBe("paused-token")
    } finally {
      delete process.env.NOODLE_TEST_TOKEN
    }
  })

  it("turns a secret off and on without its value", async () => {
    const saved = await save(await open(), (draft) => {
      row(draft, "paused").enabled = true
      row(draft, "token").enabled = false
    })
    expect(row(saved, "paused")).toMatchObject({
      enabled: true,
      status: "keychain",
    })
    expect(row(saved, "token")).toMatchObject({
      enabled: false,
      status: "disabled",
    })
    expect(await getStoredSecret(dir, "local", "token")).toBe("stored-token")
  })

  // Windows ignores the permissions of a directory.
  it.skipIf(process.platform === "win32")(
    "finishes a rename when the settings cannot be updated",
    async () => {
      const opened = await open()
      await chmod(dir, 0o555)
      const saved = await save(opened, (draft) => {
        draft.name = "dev"
      }).finally(() => chmod(dir, 0o755))
      expect(saved.name).toBe("dev")
      expect(saved.warning).toBeDefined()
      expect(await getStoredSecret(dir, "dev", "token")).toBe("stored-token")
      expect(await readFile(join(dir, "settings.yml"), "utf8")).toContain(
        "environment: local",
      )
    },
  )

  it("creates and copies environments, with secret values only when asked", async () => {
    await methods.createEnvironment({ dir, name: " qa ", color: "info" })
    expect(await file("qa")).toBe("_color=info\n")
    await expect(
      methods.createEnvironment({ dir, name: "qa" }),
    ).rejects.toThrow('An environment named "qa" already exists')
    await expect(
      methods.createEnvironment({ dir, name: "../qa" }),
    ).rejects.toThrow("invalid environment name")

    const copy = (name: string, copySecrets: boolean) =>
      methods.cloneEnvironment({ dir, source: "local", name, copySecrets })
    await copy("bare", false)
    const lines = async (name: string) => (await file(name)).split("\n").sort()
    expect(await lines("bare")).toEqual(await lines("local"))
    expect(await getStoredSecret(dir, "bare", "token")).toBeNull()
    await copy("full", true)
    expect(await getStoredSecret(dir, "full", "token")).toBe("stored-token")

    failing = "set"
    await expect(copy("half", true)).rejects.toThrow("vault is locked")
    await copy("half", true).catch(() => {})
    await expect(file("half")).rejects.toThrow("ENOENT")
  })

  it("deletes the active environment and uses another one", async () => {
    await methods.deleteEnvironment({ dir, name: "local" })
    expect(vault.size).toBe(0)
    expect(await settings()).toContain("environment: zeta\n")
    await methods.deleteEnvironment({ dir, name: "zeta" })
    expect(await settings()).not.toContain("environment:")
  })
})

it("tells what a variable stands for, but never a secret", async () => {
  await writeFile(
    join(dir, ".environments", "values.env"),
    "host=https://a.test\nempty=\n#off=1\n# @secret token\ntoken=\n",
  )
  vault.set("token", "s3cret")
  onRead = () => {
    throw new Error("the vault was read")
  }
  const value = (name: string, environment = "values") =>
    methods.variableValue({ dir, environment, name })
  expect(await value("host")).toEqual({ value: "https://a.test" })
  expect(await value("empty")).toEqual({ value: "" })
  expect(await value("token")).toEqual({ secret: true })
  for (const name of ["off", "nope", "toString"])
    await expect(value(name)).rejects.toThrow("is not defined")
  await expect(value("host", "../values")).rejects.toThrow()
})
