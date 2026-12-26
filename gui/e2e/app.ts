import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { dirname, join } from "node:path"
import { test as base, expect, type Page } from "@playwright/test"

const home = process.env.NOODLE_E2E_HOME!

/** A server that answers with what it got; /slow never answers, and /moved redirects. */
async function startApi() {
  const server = createServer(async (request, response) => {
    if (request.url === "/slow") return
    if (request.url === "/moved")
      return response.writeHead(302, { location: "/ping" }).end()
    let body = ""
    for await (const chunk of request) body += chunk
    response.setHeader("content-type", "application/json")
    response.end(
      JSON.stringify({ method: request.method, path: request.url, body }),
    )
  })
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done))
  const { port } = server.address() as AddressInfo
  return {
    url: `http://127.0.0.1:${port}`,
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
  ) {}

  read = (file: string) => readFile(join(this.dir, file), "utf8")
  async write(file: string, text: string) {
    await mkdir(dirname(join(this.dir, file)), { recursive: true })
    await writeFile(join(this.dir, file), text)
  }
  config = () => readFile(join(home, ".config/noodle/config.yml"), "utf8")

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
    const app = new App(page, join(root, "shop"), api.url)
    // Without the cookie jar, which would use the keychain of the user.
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
