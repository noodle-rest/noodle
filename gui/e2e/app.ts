import {
  appendFile,
  mkdir,
  mkdtemp,
  readFile,
  writeFile,
} from "node:fs/promises"
import { createServer, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"
import { dirname, join } from "node:path"
import { test as base, expect, type Page } from "@playwright/test"

const home = process.env.NOODLE_E2E_HOME!

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR4nGP4z8CAFWEXHbQSACj/P8Fu7N9hAAAAAElFTkSuQmCC",
  "base64",
)
/** Pages that are only as valid as a viewer needs. */
const PDF = `%PDF-1.4
1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj
2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj
3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 900]>>endobj
trailer<</Root 1 0 R>>`
const annotated = (annotation: string) =>
  PDF.replace("/Pages 2 0 R", "/Pages 2 0 R/AcroForm<</Fields[4 0 R]>>")
    .replace("900]", "900]/Annots[4 0 R]")
    .replace(
      "trailer",
      `4 0 obj<</Type/Annot/Rect[0 0 300 900]${annotation}>>endobj\ntrailer`,
    )
export const FILES: Record<string, { type: string; body: string | Buffer }> = {
  "/picture": { type: "image/png", body: PNG },
  "/broken-picture": { type: "image/png", body: "not a picture" },
  "/large-picture": {
    type: "image/png",
    body: Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]),
  },
  "/drawing": {
    type: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><circle cx="20" cy="20" r="20"/></svg>',
  },
  // Its bytes are not UTF-8, so its text is not the picture.
  "/utf16-drawing": {
    type: "image/svg+xml",
    body: Buffer.from(
      '\ufeff<?xml version="1.0" encoding="UTF-16"?><svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"/>',
      "utf16le",
    ),
  },
  "/document": { type: "application/pdf", body: PDF },
  // The whole page is a link, or a field of a form.
  "/linked-document": {
    type: "application/pdf",
    body: annotated("/Subtype/Link/A<</S/URI/URI(https://noodle.invalid/)>>"),
  },
  "/form": {
    type: "application/pdf",
    body: annotated("/Subtype/Widget/FT/Tx/T(name)/F 4/DA(/Helv 12 Tf 0 g)"),
  },
  // Under the limit of 5 MB, but over it once it is formatted.
  "/large.json": {
    type: "application/json",
    body: JSON.stringify({
      items: Array.from({ length: 120_000 }, (_, id) => ({
        id,
        value: "text",
      })),
    }),
  },
  "/users.json": {
    type: "application/json",
    body: JSON.stringify({
      total: 3,
      users: ["Ada", "Bob", "Cy"].map((name, index) => ({
        id: index + 1,
        name,
        active: index !== 1,
        bio: `${name} writes. `.repeat(60),
      })),
      file: `data:image/png;base64,${"A".repeat(70_000)}`,
    }),
  },
  "/openapi.json": {
    type: "application/json",
    body: JSON.stringify({
      openapi: "3.0.3",
      info: { title: "Pets", version: "1" },
      paths: {
        "/pets": {
          get: { summary: "List pets", tags: ["pets"], responses: {} },
          post: {
            summary: "Add a pet",
            tags: ["pets"],
            callbacks: { added: {} },
            responses: {},
          },
          trace: { responses: {} },
        },
      },
    }),
  },
  "/compact.json": { type: "application/json", body: '{"a":1.0,"b":[2]}' },
  "/lines": { type: "application/x-ndjson", body: '1\n{"id":2}\n' },
  "/broken.json": { type: "application/json", body: '{"a":' },
  "/compact.xml": { type: "text/xml", body: "<a><b>1</b><c/></a>" },
  "/archive": { type: "application/zip", body: Buffer.from([80, 75, 0, 255]) },
}

const STREAMS: Record<string, string> = {
  "/stream/events": "text/event-stream",
  "/stream/lines": "application/x-ndjson",
  "/stream/json": "application/json",
}

/** A server that answers with what it got, or with one of the files; /slow never answers, /moved redirects, /token gives an OAuth 2 token to any client but "bad", and to "late" what `push` and `end` give it, /cookies sets two, and /stream/ sets one and stays open for `push`. */
async function startApi() {
  let stream: ServerResponse | undefined
  const server = createServer(async (request, response) => {
    if (request.url === "/slow") return
    const type = STREAMS[request.url!]
    if (type) {
      stream = response.writeHead(200, {
        "content-type": type,
        "set-cookie": "live=1; Path=/",
      })
      return stream.flushHeaders()
    }
    if (request.url === "/moved")
      return response.writeHead(302, { location: "/ping" }).end()
    const file = FILES[request.url!]
    if (file) {
      response.setHeader("content-type", file.type)
      return response.end(file.body)
    }
    if (request.url === "/cookies")
      response.setHeader("set-cookie", ["id=1; Path=/", "theme=dark"])
    let body = ""
    for await (const chunk of request) body += chunk
    response.setHeader("content-type", "application/json")
    if (request.url === "/token") {
      if (body.includes("client_id=late")) {
        stream = response.writeHead(401)
        return stream.flushHeaders()
      }
      if (!body.includes("client_id=bad"))
        return response.end('{"access_token":"tok-1","expires_in":2530}')
      return response.writeHead(401).end('{"error":"invalid_client"}')
    }
    response.end(
      JSON.stringify({ method: request.method, path: request.url, body }),
    )
  })
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}`,
    push: (text: string) => stream!.write(text),
    end: () => stream!.end(),
    stop: () => {
      server.closeAllConnections()
      server.close()
    },
  }
}

export class App {
  constructor(
    readonly page: Page,
    readonly dir: string,
    readonly api: string,
    /** Sends more of the open stream. */
    readonly push: (text: string) => void,
    readonly endStream: () => void,
  ) {}

  read = (file: string) => readFile(join(this.dir, file), "utf8")
  async write(file: string, text: string) {
    await mkdir(dirname(join(this.dir, file)), { recursive: true })
    await writeFile(join(this.dir, file), text)
  }
  config = () => readFile(join(home, ".config/noodle/config.yml"), "utf8")
  /** Changes the settings of the app, as if they were from the last time. */
  async configure(lines: string) {
    await appendFile(join(home, ".config/noodle/config.yml"), `${lines}\n`)
    await this.page.reload()
    await expect(this.row("Ping")).toBeVisible()
  }

  /** A row of the sidebar, by its whole name. */
  row = (name: string) =>
    this.page
      .getByRole("complementary")
      .getByRole("button")
      .filter({ has: this.page.getByText(name, { exact: true }) })
  /** The mark of unsaved changes on a row. */
  unsaved = (name: string) => this.row(name).getByLabel("Unsaved changes")
  dialog = (name: string | RegExp) => this.page.getByRole("dialog", { name })
  url = () => this.page.getByRole("main").getByLabel("URL", { exact: true })
  request = () => this.page.getByRole("region", { name: "Request" })
  response = () => this.page.getByRole("region", { name: "Response" })
  button = (name: string) =>
    this.page.getByRole("main").getByRole("button", { name, exact: true })

  async open(name: string) {
    await this.row(name).click()
    await expect(this.page.getByRole("main", { name })).toBeVisible()
  }
  /** Not `fill`, whose selection the editor can undo on a slow computer, so that the text is only added. */
  async fillUrl(text: string) {
    await this.url().click()
    await this.page.keyboard.press("Meta+a")
    if (text) await this.page.keyboard.insertText(text)
    else await this.page.keyboard.press("Delete")
  }
  /** Chooses in the list of a Select. */
  async choose(
    select: string,
    option: string,
    inside = this.page.locator("body"),
  ) {
    await inside.getByRole("combobox", { name: select }).click()
    // Not in the copy of the list before, which still fades out.
    await this.page
      .getByRole("listbox")
      .getByRole("option", { name: option, exact: true })
      .click()
  }
}

/** Every test gets its own collection, open in the browser. */
export const test = base.extend<{ app: App }>({
  app: async ({ page }, use) => {
    const api = await startApi()
    // Each in its own folder: the noodle of the last test may still save history.
    const root = await mkdtemp(join(home, "test-"))
    const app = new App(page, join(root, "shop"), api.url, api.push, api.end)
    // Without the cookie jar, which only cookies.e2e.ts tests.
    const settings = "schema_version: 2\ncookies:\n  enabled: false\n"
    await app.write("settings.yml", `${settings}environment: local\n`)
    await app.write(".environments/local.env", `base_url=${api.url}\n`)
    await app.write(
      ".environments/staging.env",
      `base_url=${api.url}/staging\n`,
    )
    await app.write(
      "ping.yml",
      "name: Ping\nmethod: GET\nurl: $base_url/ping\nassert:\n  - expression: status\n    operator: equals\n    value: 200\n",
    )
    await app.write(
      "users/list.yml",
      "name: List users\nmethod: GET\nurl: $base_url/users\n",
    )
    await app.write("../blog/settings.yml", settings)
    await app.write(
      "../blog/posts.yml",
      `name: Posts\nmethod: GET\nurl: ${api.url}/posts\n`,
    )
    await mkdir(join(home, ".config/noodle"), { recursive: true })
    await writeFile(
      join(home, ".config/noodle/config.yml"),
      `collections:\n  - ${JSON.stringify(app.dir)}\n  - ${JSON.stringify(join(root, "blog"))}\n`,
    )
    const errors: Error[] = []
    page.on("pageerror", (error) => errors.push(error))
    await page.goto("/")
    // The first page waits until Vite has prepared the packages.
    await expect(app.row("Ping")).toBeVisible({ timeout: 20_000 })
    await use(app)
    expect(errors).toEqual([])
    api.stop()
  },
})

export { expect }
