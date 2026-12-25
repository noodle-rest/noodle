import { afterEach, beforeEach, describe, expect, it } from "bun:test"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { runExport } from "../src/app/export"
import { runImport } from "../src/app/import"
import { collectionAudit, collectionInspect } from "../src/app/services"
import { insomniaImporter } from "../src/converters/insomnia"
import { openApiImporter } from "../src/converters/openapi"
import { postmanImporter } from "../src/converters/postman"
import { swaggerImporter } from "../src/converters/swagger"
import { filestore, loadSettings } from "../src/filestore"
import { requestEquals } from "../src/hooks/draftUtils"
import { lang } from "../src/lang"
import { substitute } from "../src/requests/substitute"
import type { Folder, Request } from "../src/schema"

const NOTES = [
  "# Get a user",
  "",
  "- \"quoted\" and 'single': yes",
  "    indented $HOST {{id}}",
  "\ttabbed",
  "",
  "Olá 👋 # not a comment",
].join("\n")

const request = (over: Partial<Request> = {}): Request => ({
  id: "users/get",
  name: "Get",
  method: "GET",
  url: "https://a.test/users",
  headers: {},
  params: [],
  timeout: 0,
  ...over,
})
const folder = (over: Partial<Folder> = {}): Folder => ({
  id: "users",
  name: "Users",
  path: "users",
  children: [],
  ...over,
})

describe("format", () => {
  it.each([
    ["Markdown", NOTES],
    ["one line", "Hello"],
    ["a leading #", "# Title"],
    ["a YAML lookalike", "null"],
    ["a document marker", "a\n---\nb"],
    ["control characters", "a\u0007\nb"],
    ["a line separator", "a\u2028b\nc"],
    ["a next-line character", "a\u0085b\nc"],
    ["a byte-order mark", "a\ufeffb\nc"],
    ["a lone surrogate", "a\ud800b\nc"],
  ])("round-trips %s", (_name, description) => {
    const yaml = lang.serializeRequest(request({ description }))
    expect(lang.parseRequest("users/get", yaml).description).toBe(description)
    expect(
      lang.parseFolder(lang.serializeFolder(folder({ description })))
        .description,
    ).toBe(description)
  })

  it("writes multi-line text as a block after the name", () => {
    expect(lang.serializeRequest(request({ description: "# A\n\n\tB" }))).toBe(
      lang
        .serializeRequest(request())
        .replace("name: Get\n", "name: Get\ndescription: |-\n  # A\n\n  \tB\n"),
    )
  })

  it("trims, normalizes line endings, and omits empty text", () => {
    const parse = (text: string) =>
      lang.parseRequest(
        "a",
        `name: A\nmethod: GET\nurl: http://a\ndescription: ${JSON.stringify(text)}\n`,
      )
    expect(parse("\n  a\r\nb \n").description).toBe("a\nb")
    expect("description" in parse(" \n ")).toBe(false)
    const plain = lang.serializeRequest(request())
    expect(plain).not.toContain("description")
    expect(lang.serializeRequest(request({ description: " \n " }))).toBe(plain)
    expect(lang.serializeFolder(folder({ description: "" }))).toBe(
      lang.serializeFolder(folder()),
    )
  })

  it.each(["5", "null", "[a]", "{ content: a }"])("rejects %s", (value) => {
    expect(() =>
      lang.parseRequest(
        "a",
        `name: A\nmethod: GET\nurl: http://a\ndescription: ${value}\n`,
      ),
    ).toThrow('lang.parseRequest: "description" must be a string')
    expect(() => lang.parseFolder(`description: ${value}\n`)).toThrow(
      'lang.parseFolder: "description" must be a string',
    )
  })

  it("drops the description before variables are substituted", () => {
    const description = "$HOST and $MISSING"
    const result = substitute(request({ url: "https://$HOST/", description }), {
      name: "e",
      vars: { HOST: "a.test" },
    })
    expect(result.url).toBe("https://a.test/")
    expect("description" in result).toBe(false)
  })

  it("counts description and Send Cookies edits as changes", () => {
    expect(requestEquals(request(), request({ description: "a" }))).toBe(false)
    expect(requestEquals(request(), request({ sendCookies: false }))).toBe(
      false,
    )
    expect(requestEquals(request(), request({ sendCookies: true }))).toBe(true)
  })
})

const postmanSource = (item: object[], description?: unknown) =>
  JSON.stringify({
    info: {
      name: "Shop",
      ...(description === undefined ? {} : { description }),
      schema:
        "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    item,
  })
const openApiSource = {
  openapi: "3.0.3",
  info: { title: "Shop", version: "1", description: "API $notes" },
  tags: [{ name: "Users", description: "Tag notes" }, { name: "Unused" }],
  paths: {
    "/users": {
      parameters: [
        { name: "q", in: "query", description: "SECRET", schema: {} },
      ],
      post: {
        summary: "Create",
        description: "Create {{notes}}\n\nSecond",
        tags: ["Users"],
        parameters: [
          { name: "X-A", in: "header", description: "SECRET", schema: {} },
        ],
        requestBody: {
          description: "SECRET",
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: { a: { type: "string", description: "SECRET" } },
              },
            },
          },
        },
      },
    },
  },
}

function parts(result: {
  collection: { items: import("../src/schema").CollectionItem[] }
}) {
  const [item] = result.collection.items
  if (item?.type !== "folder") throw new Error("expected a folder")
  const [child] = item.data.children
  if (child?.type !== "request") throw new Error("expected a request")
  return { folder: item.data, request: child.data }
}

function descriptionWarnings(warnings: object[] | undefined) {
  expect(JSON.stringify(warnings ?? [])).not.toContain("SECRET")
  return (warnings ?? []).filter(
    (warning) => "field" in warning && warning.field === "description",
  )
}

describe("import", () => {
  it("reads OpenAPI operation, tag, and info descriptions", () => {
    const result = openApiImporter.import(JSON.stringify(openApiSource))
    if (result instanceof Promise) throw new Error("expected a sync import")
    expect(result.description).toBe("API $notes")
    expect(parts(result).folder.description).toBe("Tag notes")
    expect(parts(result).request).toMatchObject({
      name: "Create",
      description: "Create {{notes}}\n\nSecond",
    })
    expect(descriptionWarnings(result.warnings)).toHaveLength(1)
  })

  it.each([
    {
      parameters: [
        { $ref: "#/components/parameters/A", description: "SECRET" },
      ],
    },
    {
      requestBody: {
        $ref: "#/components/requestBodies/B",
        description: "SECRET",
      },
    },
    { parameters: [{ $ref: "#/components/parameters/Alias" }] },
    { requestBody: { $ref: "#/components/requestBodies/Alias" } },
    {
      requestBody: {
        content: {
          "application/x-www-form-urlencoded": {
            schema: {
              type: "object",
              properties: {
                a: { $ref: "https://a.test/s.json", description: "SECRET" },
              },
            },
          },
        },
      },
    },
  ])(
    "warns about a description beside a 3.1 reference: %j",
    async (operation) => {
      const result = await openApiImporter.import(
        JSON.stringify({
          openapi: "3.1.0",
          info: { title: "Shop", version: "1" },
          servers: [{ url: "https://a.test" }],
          paths: { "/users": { post: operation } },
          components: {
            parameters: {
              A: { name: "a", in: "query", schema: {} },
              Alias: {
                $ref: "#/components/parameters/A",
                description: "SECRET",
              },
            },
            requestBodies: {
              Alias: {
                $ref: "#/components/requestBodies/B",
                description: "SECRET",
              },
              B: { content: { "application/json": { example: {} } } },
            },
          },
        }),
      )
      expect(descriptionWarnings(result.warnings)).toHaveLength(1)
    },
  )

  const noted = { type: "string", description: "SECRET" }
  const json = (schema: object) => ({ content: { "application/json": schema } })
  it.each(
    ["3.0.3", "3.1.0"].flatMap((version) =>
      [
        { parameters: [{ name: "a", in: "query", schema: noted }] },
        {
          parameters: [{ name: "a", in: "query", ...json({ schema: noted }) }],
        },
        { requestBody: json({ schema: noted }) },
        {
          requestBody: json({
            schema: { type: "object", properties: { a: noted } },
          }),
        },
        {
          parameters: [
            {
              name: "a",
              in: "query",
              schema: { $ref: "#/components/schemas/S" },
            },
          ],
        },
        {
          requestBody: json({ schema: { $ref: "#/components/schemas/S" } }),
        },
      ].map((operation) => [version, operation] as const),
    ),
  )(
    "warns when only an OpenAPI %s schema has a description: %j",
    async (openapi, operation) => {
      const result = await openApiImporter.import(
        JSON.stringify({
          openapi,
          info: { title: "Shop", version: "1" },
          servers: [{ url: "https://a.test" }],
          paths: { "/users": { post: operation } },
          components: { schemas: { S: noted } },
        }),
      )
      expect(descriptionWarnings(result.warnings)).toHaveLength(1)
    },
  )

  it.each([
    [{ in: "query", name: "q", type: "string", description: "SECRET" }],
    [{ in: "formData", name: "f", type: "string", description: "SECRET" }],
    [{ in: "body", name: "b", schema: {}, description: "SECRET" }],
  ])("reads Swagger descriptions and warns once for %j", async (parameter) => {
    const result = await swaggerImporter.import(
      JSON.stringify({
        swagger: "2.0",
        info: { title: "Shop", version: "1", description: "API" },
        host: "a.test",
        tags: [{ name: "Users", description: "Tag notes" }],
        paths: {
          "/users": {
            post: {
              tags: ["Users"],
              description: "Create",
              parameters: [parameter],
            },
          },
        },
      }),
    )
    expect(result.description).toBe("API")
    expect(parts(result).folder.description).toBe("Tag notes")
    expect(parts(result).request.description).toBe("Create")
    expect(descriptionWarnings(result.warnings)).toHaveLength(1)
  })

  it.each([
    ["strings", (content: string) => content],
    ["objects", (content: string) => ({ content, type: "text/markdown" })],
  ])("reads Postman descriptions given as %s", async (_name, text) => {
    const result = await postmanImporter.import(
      postmanSource(
        [
          {
            name: "Users",
            description: text("Folder {{x-y z}}"),
            item: [
              {
                name: "Get",
                request: {
                  method: "GET",
                  description: text("Request {{x-y z}}"),
                  header: [
                    { key: "A", value: "1", description: text("SECRET") },
                  ],
                  url: {
                    raw: "https://a.test/?q=1",
                    query: [
                      { key: "q", value: "1", description: text("SECRET") },
                    ],
                  },
                },
              },
            ],
          },
        ],
        text("Collection"),
      ),
    )
    expect(result.description).toBe("Collection")
    expect(parts(result).folder.description).toBe("Folder {{x-y z}}")
    expect(parts(result).request.description).toBe("Request {{x-y z}}")
    expect(result.warnings).toHaveLength(1)
    expect(descriptionWarnings(result.warnings)).toMatchObject([
      { code: "unsupported-description", itemPath: ["Shop", "Users", "Get"] },
    ])
  })

  it("reads Insomnia descriptions without a template warning", async () => {
    const result = await insomniaImporter.import(
      JSON.stringify({
        _type: "export",
        __export_format: 4,
        resources: [
          {
            _id: "wrk_1",
            _type: "workspace",
            name: "Shop",
            description: "Workspace",
          },
          {
            _id: "fld_1",
            _type: "request_group",
            parentId: "wrk_1",
            name: "Users",
            description: "Folder",
          },
          {
            _id: "req_1",
            _type: "request",
            parentId: "fld_1",
            name: "Get",
            method: "GET",
            url: "https://a.test/",
            description: "Request {% uuid %} {{ x }}",
            headers: [{ name: "A", value: "1", description: "SECRET" }],
            parameters: [{ name: "q", value: "1", description: "SECRET" }],
          },
        ],
      }),
    )
    expect(result.description).toBe("Workspace")
    expect(parts(result).folder.description).toBe("Folder")
    expect(parts(result).request.description).toBe("Request {% uuid %} {{ x }}")
    expect(result.warnings).toHaveLength(1)
    expect(descriptionWarnings(result.warnings)).toHaveLength(1)
  })

  it("adds no warning or description when the source has none", async () => {
    const result = await postmanImporter.import(
      postmanSource([
        {
          name: "Users",
          item: [{ name: "Get", request: { method: "GET", url: "http://a/" } }],
        },
      ]),
    )
    expect(result.warnings ?? []).toEqual([])
    expect("description" in result).toBe(false)
    expect("description" in parts(result).folder).toBe(false)
    expect("description" in parts(result).request).toBe(false)
  })
})

describe("on disk", () => {
  let dir: string
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "noodle-descriptions-"))
  })
  afterEach(() => rm(dir, { recursive: true, force: true }))

  async function shop() {
    const root = join(dir, "shop")
    await mkdir(join(root, "users"), { recursive: true })
    await writeFile(
      join(root, "settings.yml"),
      "schema_version: 2\nname: Shop\ndescription: Collection notes\n",
    )
    await writeFile(
      join(root, "users", "folder.yml"),
      lang.serializeFolder(folder({ description: NOTES })),
    )
    await filestore.saveRequest(root, request({ description: NOTES }))
    return root
  }

  it("keeps descriptions through load, inspect, and audit --fix", async () => {
    const root = await shop()
    const loaded = parts({ collection: await filestore.loadCollection(root) })
    expect(loaded.folder.description).toBe(NOTES)
    expect(loaded.request.description).toBe(NOTES)
    expect((await collectionInspect(root)).tree).toMatchObject([
      { description: NOTES, children: [{ description: NOTES }] },
    ])
    await collectionAudit(root, true)
    expect(
      lang.parseFolder(await readFile(join(root, "users/folder.yml"), "utf8"))
        .description,
    ).toBe(NOTES)
  })

  it.each(["description: Mine\n", ""])(
    "keeps the settings of an existing collection (%j)",
    async (own) => {
      const source = join(dir, "api.json")
      await writeFile(source, JSON.stringify(openApiSource))
      const root = join(dir, "existing")
      await mkdir(root)
      const settings = `schema_version: 2\nname: Existing\n${own}`
      await writeFile(join(root, "settings.yml"), settings)
      await runImport({
        source,
        silent: true,
        destination: { kind: "current", collectionDir: root },
      })
      expect((await loadSettings(root)).description).toBe(
        own ? "Mine" : undefined,
      )
      const loaded = parts({ collection: await filestore.loadCollection(root) })
      expect(loaded.folder.description).toBe("Tag notes")
    },
  )

  it.each(["openapi", "postman"] as const)(
    "round-trips descriptions through a %s export",
    async (format) => {
      const root = await shop()
      const output = join(dir, format === "openapi" ? "api.yml" : "postman")
      await runExport({ collection: root, format, output })
      const source =
        format === "openapi"
          ? output
          : join(output, "collection.postman_collection.json")
      const imported = await runImport({
        source,
        outputDir: join(dir, "imported"),
        silent: true,
      })
      const loaded = parts({
        collection: await filestore.loadCollection(imported.path),
      })
      expect((await loadSettings(imported.path)).description).toBe(
        "Collection notes",
      )
      expect(loaded.folder.description).toBe(NOTES)
      expect(loaded.request.description).toBe(NOTES)
      expect(imported.warnings ?? []).toEqual([])
    },
  )
})
