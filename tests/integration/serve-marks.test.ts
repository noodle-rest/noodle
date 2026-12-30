import { existsSync } from "node:fs"
import { afterEach, beforeEach, describe, expect, it } from "bun:test"
import {
  mkdir,
  mkdtemp,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createServer } from "../../src/app/serve"
import { parseChanges } from "../../src/git"

const { methods } = createServer(() => {})
const REQUEST = "name: List\nmethod: GET\nurl: https://example.com\n"

/** The programs of these tests are for a shell. */
const isWindows = process.platform === "win32"

let base: string
/** Three folders below the start of the repository. */
let dir: string

const write = (file: string, text = REQUEST) => writeFile(join(dir, file), text)
const git = (...args: string[]) => {
  const { success, stdout, stderr } = Bun.spawnSync([
    "git",
    ...["-c", "user.name=Test", "-c", "user.email=test@example.com"],
    ...["-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null"],
    ...["-C", base],
    ...args,
  ])
  if (!success) throw new Error(stderr.toString())
  return stdout.toString().trim()
}

beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), "noodle-marks-")))
  dir = join(base, "docs", "api", "my requests")
  await mkdir(join(dir, "users"), { recursive: true })
  await write("settings.yml", "schema_version: 2\n")
  await write("ping.yml")
  await write("users/list.yml")
})
afterEach(() => rm(base, { recursive: true, force: true }))

describe("Git changes", () => {
  it("finds the repository in a folder above, also through a link", async () => {
    git("init", "-q")
    git("add", ".")
    git("commit", "-qm", "first")
    await writeFile(join(base, "docs", "other.yml"), "a: 1\n")
    await write("users/list.yml", REQUEST.replace("GET", "POST"))
    await write("users/ñandú list.yml")
    await write("added.yml")
    git("add", "docs/api/my requests/added.yml")
    const changes = {
      "users/list": "changed",
      "users/ñandú list": "new",
      added: "new",
    } as const
    const found = await methods.gitChanges({ dir })
    expect(
      Object.fromEntries(
        Object.entries(found).map(([id, it]) => [id.normalize("NFC"), it]),
      ),
    ).toEqual(changes)
    const link = join(base, "link")
    await symlink(dir, link, "junction")
    expect(Object.keys(await methods.gitChanges({ dir: link }))).toHaveLength(3)

    expect(await methods.gitVersions({ dir, id: "users/list" })).toEqual({
      before: REQUEST,
      after: REQUEST.replace("GET", "POST"),
    })
    expect(await methods.gitVersions({ dir, id: "added" })).toEqual({
      before: null,
      after: REQUEST,
    })
    await expect(
      methods.gitVersions({ dir, id: "../../../x" }),
    ).rejects.toThrow()
  })

  it("has none without a repository, and all as new without a commit", async () => {
    expect(await methods.gitChanges({ dir })).toEqual({})
    git("init", "-q")
    expect(await methods.gitChanges({ dir })).toMatchObject({
      ping: "new",
      "users/list": "new",
    })
  })

  it.skipIf(isWindows)(
    "runs no program that the repository names",
    async () => {
      const ran = join(base, "ran")
      const program = `touch '${ran}'; cat`
      git("init", "-q")
      await writeFile(join(base, ".gitattributes"), "*.yml filter=a=b\n")
      git("add", ".")
      git("commit", "-qm", "first")
      git("config", "filter.a=b.clean", program)
      // The same size, so that Git has to read it.
      await write("ping.yml", REQUEST.replace("GET", "PUT"))
      // It is a real trap: a plain Git falls into it.
      git("status")
      expect(existsSync(ran)).toBe(true)
      await rm(ran)
      git("config", "filter.a=b.process", program)
      git("config", "filter.a=b.required", "true")
      expect(await methods.gitChanges({ dir })).toEqual({ ping: "changed" })
      expect(existsSync(ran)).toBe(false)

      // Without an object, Git would download it with this program.
      git("config", "extensions.partialClone", "origin")
      git("config", "core.repositoryFormatVersion", "1")
      git("config", "remote.origin.url", "ssh://127.0.0.1/x")
      git("config", "remote.origin.promisor", "true")
      git("config", "core.sshCommand", program)
      const blob = git("rev-parse", "HEAD:./docs/api/my requests/ping.yml")
      await rm(join(base, ".git/objects", blob.slice(0, 2), blob.slice(2)), {
        force: true,
      })
      expect(() => git("cat-file", "blob", blob)).toThrow()
      expect(existsSync(ran)).toBe(true)
      await rm(ran)
      expect(await methods.gitVersions({ dir, id: "ping" })).toMatchObject({
        before: null,
      })
      expect(existsSync(ran)).toBe(false)
    },
  )

  it.skipIf(isWindows)(
    "does not take a folder of a clone for a repository",
    async () => {
      const ran = join(base, "ran")
      git("init", "-q", "--bare", dir)
      await write(
        "config",
        `[core]\n\trepositoryFormatVersion = 0\n\tbare = false\n\tworktree = .\n[filter "x"]\n\tclean = "touch '${ran}'; cat"\n`,
      )
      await write(".gitattributes", "*.yml filter=x\n")
      git("-C", dir, "add", "ping.yml")
      expect(existsSync(ran)).toBe(true)
      await rm(ran)
      await write("ping.yml", REQUEST.replace("GET", "PUT"))
      expect(await methods.gitChanges({ dir })).toEqual({})
      expect(existsSync(ran)).toBe(false)
    },
  )

  it("calls a file changed that Git forgot and found again", () => {
    expect(
      parseChanges(
        "D  api/a.yml\0?? api/a.yml\0 M b.yml\0 M api/x.txt\0",
        "api/",
      ),
    ).toEqual({ a: "changed" })
    expect(Object.keys(parseChanges("?? __proto__.yml\0", ""))).toEqual([
      "__proto__",
    ])
  })
})

describe("last statuses", () => {
  const statuses = () =>
    methods.lastStatuses({ dir, ids: ["ping", "users/list"] })
  const history = async (id: string, entries: string) => {
    await mkdir(join(dir, ".timeline", "users"), { recursive: true })
    await write(`.timeline/${id}.yml`, entries)
  }

  it("has the newest send that ended, and nothing for one never sent", async () => {
    expect(await statuses()).toEqual({})
    await history(
      "ping",
      `- timestamp: 3
  cancelled: true
  error:
    message: Cancelled
  request: {}
- timestamp: 2
  request: {}
  response:
    status: 404
    body: |-
      - not an entry
- timestamp: 1
  request: {}
  response:
    status: 200
`,
    )
    await history(
      "users/list",
      "- timestamp: 1\n  request: {}\n  error:\n    message: refused\n",
    )
    expect(await statuses()).toEqual({ ping: 404, "users/list": 0 })
  })

  it("skips a history that cannot be read", async () => {
    await history("ping", "- [\n")
    await history("users/list", "- response:\n    status: {a: 1}\n")
    expect(await statuses()).toEqual({})
  })
})
