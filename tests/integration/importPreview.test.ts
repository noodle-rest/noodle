import { afterEach, beforeEach, expect, it } from "bun:test"
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises"
import { existsSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { planImport, writeImport } from "../../src/app/import"
import { importWarningDocsUrl } from "../../src/converters"

let dir: string
let source: string
let out: string

const postman = (item: object[], root: object = {}) => ({
  info: {
    name: "Shop",
    schema:
      "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  item,
  ...root,
})
const purge = { name: "Purge", request: { method: "PURGE", url: "http://a/" } }
const list = { name: "List", request: { method: "GET", url: "http://a/" } }
const shop = postman(
  [{ name: "Items", auth: { type: "digest" }, item: [purge, list] }],
  { variable: [{ key: "host", value: "http://a" }] },
)

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "noodle-import-preview-"))
  source = join(dir, "source.json")
  out = join(dir, "out")
  await writeFile(source, JSON.stringify(shop))
})
afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

async function cli(...args: string[]) {
  const child = Bun.spawn(
    [process.execPath, resolve("src/app/cli.ts"), "import", source, ...args],
    { cwd: dir, stdout: "pipe", stderr: "pipe" },
  )
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  return { stdout, stderr, code }
}

async function snapshot(root: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {}
  for (const entry of await readdir(root, {
    recursive: true,
    withFileTypes: true,
  })) {
    const path = join(entry.parentPath, entry.name)
    files[path] = entry.isFile() ? await readFile(path, "utf8") : "directory"
  }
  return files
}

const COUNTS = {
  requests: 1,
  folders: 1,
  environments: 1,
  warnings: 2,
  skipped: 1,
}

it("previews a new and an existing target without writing, with the counts of the import", async () => {
  const before = await snapshot(dir)
  const preview = await cli("--dry-run", "--json", "-o", out)
  expect(preview.code).toBe(0)
  const { data } = JSON.parse(preview.stdout)
  expect(data).toMatchObject({
    dryRun: true,
    path: join(out, "shop"),
    name: "Shop",
    format: "postman",
    counts: COUNTS,
    replaces: [],
    updates: [],
    conflicts: [],
  })
  const human = await cli("--dry-run", "-o", out)
  expect(human.code).toBe(0)
  for (const text of [
    "Dry run: Shop was not imported",
    "1 request, 1 folder, 1 environment, 2 warnings, 1 skipped item",
    "items/get-list.yml",
    '"Shop / Items / Purge" ("method")',
    "Help: https://noodlerest.dev/docs/import/postman/#methods",
  ])
    expect(human.stdout).toContain(text)
  expect(await snapshot(dir)).toEqual(before)

  const imported = JSON.parse((await cli("--json", "-o", out)).stdout).data
  expect(imported).toEqual({
    path: data.path,
    name: "Shop",
    format: "postman",
    counts: COUNTS,
    formattedJsonBodies: 0,
    warnings: data.warnings,
  })
  const files = Object.entries(await snapshot(data.path))
    .filter(([, content]) => content !== "directory")
    .map(([path]) => path.slice(data.path.length + 1).replaceAll("\\", "/"))
  expect(files.sort()).toEqual(data.paths.sort())

  const after = await snapshot(dir)
  const again = JSON.parse(
    (await cli("--dry-run", "--json", "-o", out)).stdout,
  ).data
  expect(again.counts).toEqual(COUNTS)
  expect(again.replaces.sort()).toEqual([
    ".environments/default.env",
    "items/folder.yml",
    "items/get-list.yml",
  ])
  expect(again.updates).toEqual(["settings.yml"])
  expect(await snapshot(dir)).toEqual(after)
})

it("reports conflicts and exits nonzero without writing", async () => {
  await writeFile(
    source,
    JSON.stringify({
      ...shop,
      event: [
        {
          listen: "prerequest",
          script: { type: "text/javascript", exec: ['console.log("x")'] },
        },
      ],
    }),
  )
  await mkdir(join(out, "shop"), { recursive: true })
  const message = "Collection scripts require importing into a new collection"
  const json = await cli("--dry-run", "--json", "-o", out)
  expect(json.code).toBe(1)
  expect(JSON.parse(json.stdout)).toMatchObject({
    status: "error",
    data: { dryRun: true, counts: COUNTS },
    errors: [message],
  })
  const human = await cli("--dry-run", "-o", out)
  expect(human.code).toBe(1)
  expect(human.stdout).toContain(`Error: ${message}`)
  expect(await readdir(join(out, "shop"))).toEqual([])

  await rm(out, { recursive: true })
  await writeFile(out, "a file")
  const blocked = await cli("--dry-run", "-o", out)
  expect(blocked.code).toBe(1)
  expect(blocked.stderr).toContain("import output is not a directory")
  expect(await readFile(out, "utf8")).toBe("a file")
})

it("lists conflicting paths and checks the target again before writing", async () => {
  const root = join(dir, "current")
  await mkdir(join(root, "items"), { recursive: true })
  const options = {
    source,
    destination: { kind: "current" as const, collectionDir: root },
  }
  const plan = await planImport(options)
  expect(plan.conflicts).toEqual([])
  // Missing here, so the upgrade creates it.
  expect(plan.paths).toContain("settings.yml")
  expect(plan.updates).toEqual([])
  await writeImport(plan)
  expect(await readdir(root)).toContain("settings.yml")
  await rm(join(root, "items"), { recursive: true })
  await rm(join(root, ".environments"), { recursive: true })
  await mkdir(join(root, "items"))
  const existing = join(root, "items", "get-list.yml")
  await writeFile(existing, "original")
  const before = await snapshot(root)
  await expect(writeImport(plan)).rejects.toThrow(
    "import conflicts:\nitems/get-list.yml",
  )
  expect((await planImport(options)).conflicts).toEqual(["items/get-list.yml"])
  expect(await snapshot(root)).toEqual(before)
})

it("downloads a URL once for the preview and the import", async () => {
  let downloads = 0
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch() {
      downloads++
      return Response.json(shop)
    },
  })
  try {
    const plan = await planImport({
      source: `${server.url}shop.json`,
      outputDir: out,
      proxyPolicy: { kind: "direct", source: "global" },
    })
    const result = await writeImport(plan)
    expect(result).toEqual(plan.summary)
    expect(downloads).toBe(1)
  } finally {
    await server.stop(true)
  }
})

it("explains an import in which every item was skipped", async () => {
  await writeFile(source, JSON.stringify(postman([purge])))
  await expect(planImport({ source, outputDir: out })).rejects.toThrow(
    'every item was skipped:\n"Shop / Purge" ("method")',
  )
})

it("links every warning format to its migration page", () => {
  expect(
    importWarningDocsUrl({
      code: "openapi-field-not-converted",
      format: "swagger",
    }),
  ).toBe("https://noodlerest.dev/docs/import/openapi/#what-is-not-imported")
  expect(
    importWarningDocsUrl({ code: "import-cleanup-failed", format: "import" }),
  ).toBe("https://noodlerest.dev/docs/import/import/#cleanup-warnings")
})

it("predicts failures of the write in an existing collection", async () => {
  const root = join(out, "shop")
  const plan = () => planImport({ source, outputDir: out })
  await mkdir(root, { recursive: true })

  await writeFile(join(root, "items"), "a file")
  expect((await plan()).conflicts).toEqual(["items"])
  await rm(join(root, "items"))

  await mkdir(join(root, "items"))
  await writeFile(join(root, "other.yml"), "name: Other")
  if (process.platform !== "win32") {
    await symlink(join(root, "other.yml"), join(root, "items", "get-list.yml"))
    expect((await plan()).conflicts).toEqual(["items/get-list.yml"])
    await rm(join(root, "items", "get-list.yml"))
  }
  await rm(join(root, "other.yml"))

  await writeFile(join(root, "settings.yml"), "bogus: 1\n")
  expect((await plan()).error).toContain("bogus")
  await rm(join(root, "settings.yml"))
  expect((await plan()).error).toBeUndefined()
})

it.if(process.platform !== "win32")(
  "escapes terminal controls from the source",
  async () => {
    await writeFile(
      source,
      JSON.stringify({
        openapi: "3.0.3",
        info: { title: "T" },
        servers: [{ url: "https://a.test", description: "a\u001b[31mX" }],
        paths: { "/p": { get: {} } },
      }),
    )
    const { stdout, code } = await cli("--dry-run", "-o", out)
    expect(code).toBe(0)
    expect(stdout).toContain(".environments/a\\u001b[31mX.env")
    expect(stdout).not.toContain("\u001b[31mX")
  },
)

it("lists the files that upgrading an older collection changes", async () => {
  const root = join(out, "shop")
  const files: Record<string, string> = {
    "settings.yml": "name: Old\n",
    "a/folder.yml": "meta:\n  name: A\nauth:\n  type: bearer\n  token: t\n",
    "a/inherits.yml": "name: Inherits\nmethod: GET\nurl: http://a.test\n",
    "a/explicit.yml":
      "name: Explicit\nmethod: GET\nurl: http://a.test\nauth:\n  type: inherit\n",
    "a/none/folder.yml": "meta:\n  name: None\nauth:\n  type: none\n",
    "a/none/nested.yml": "name: Nested\nmethod: GET\nurl: http://a.test\n",
    "top.yml": "name: Top\nmethod: GET\nurl: http://a.test\n",
  }
  for (const [path, content] of Object.entries(files)) {
    await mkdir(join(root, path, ".."), { recursive: true })
    await writeFile(join(root, path), content)
  }
  const plan = await planImport({ source, outputDir: out })
  expect(plan.error).toBeUndefined()
  await writeImport(plan)
  const changed: string[] = []
  for (const [path, content] of Object.entries(files))
    if ((await readFile(join(root, path), "utf8")) !== content)
      changed.push(path)
  expect(changed).toContain("a/inherits.yml")
  expect(plan.updates.sort()).toEqual(changed.sort())
  expect(plan.paths).toEqual(expect.arrayContaining(changed))
})

it("refuses to change the auth or headers of requests in a folder", async () => {
  const root = join(out, "shop")
  const old = "name: Old\nmethod: GET\nurl: http://a.test\n"
  const auth = "schema_version: 2\nauth:\n  type: bearer\n  token: $T\n"
  await mkdir(join(root, "items", "deep"), { recursive: true })
  await writeFile(join(root, "items", "deep", "old.yml"), old)
  const plan = () =>
    planImport({
      source,
      destination: { kind: "current", collectionDir: root },
    })
  const bearer = { type: "bearer", bearer: [{ key: "token", value: "x" }] }
  const importFolder = (folder: object) =>
    writeFile(
      source,
      JSON.stringify(postman([{ name: "Items", item: [list], ...folder }])),
    )

  // Neither side has auth, so nothing changes.
  await importFolder({})
  const allowed = await plan()
  expect(allowed.error).toBeUndefined()

  // The imported folder would turn off the auth of the collection.
  await writeFile(join(root, "settings.yml"), auth)
  const refused = await plan()
  expect(refused.conflicts).toEqual(["items/folder.yml"])
  expect(refused.error).toContain("requests already in:\nitems\n")
  // The write checks again.
  await expect(writeImport(allowed)).rejects.toThrow("requests already in")
  expect(await readdir(join(root, "items"))).toEqual(["deep"])

  await writeFile(join(root, "settings.yml"), "schema_version: 2\n")
  await importFolder({ auth: bearer })
  expect((await plan()).conflicts).toEqual(["items/folder.yml"])
  // Another case is the same folder where the disk says so.
  await rename(join(root, "items"), join(root, "Items"))
  expect((await plan()).conflicts).toEqual(
    existsSync(join(root, "items")) ? ["items/folder.yml"] : [],
  )
  await rename(join(root, "Items"), join(root, "items"))
  // A request with auth of its own does not inherit it.
  const own = `${old}auth:\n  type: none\n`
  await writeFile(join(root, "items", "deep", "old.yml"), own)
  expect((await plan()).error).toBeUndefined()
  // Neither does one in a folder with auth.
  await writeFile(join(root, "items", "deep", "old.yml"), old)
  await writeFile(
    join(root, "items", "deep", "folder.yml"),
    "meta:\n  name: Deep\nauth:\n  type: none\n",
  )
  expect((await plan()).error).toBeUndefined()
  // The upgrade of an older collection takes that "none" out.
  await writeFile(join(root, "settings.yml"), "{}\n")
  expect((await plan()).error).toContain("requests already in")
  await writeFile(join(root, "settings.yml"), "schema_version: 2\n")
  await rm(join(root, "items", "deep", "folder.yml"))
  expect((await plan()).error).toContain("requests already in")
  // A link is the folder that it leads to.
  await rename(join(root, "items"), join(root, "real"))
  symlinkSync(join(root, "real"), join(root, "items"), "junction")
  expect((await plan()).error).toContain("requests already in")
  await rm(join(root, "items"))
  await rename(join(root, "real"), join(root, "items"))
  // An imported folder in between keeps the auth away.
  const deep = { name: "Deep", item: [{ ...list, name: "New" }] }
  await importFolder({
    auth: bearer,
    item: [{ ...deep, auth: { type: "noauth" } }],
  })
  expect((await plan()).error).toBeUndefined()
  await importFolder({ auth: bearer })
  // Without requests of its own, the folder can take the settings.
  await rm(join(root, "items", "deep", "old.yml"))
  expect((await plan()).error).toBeUndefined()
})
