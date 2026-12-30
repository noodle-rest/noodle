import { readdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { expect, test, type App } from "./app"

const jarFolder = join(process.env.NOODLE_E2E_HOME!, ".config/noodle/cookies")

const pane = ({ page }: App) => page.getByRole("region", { name: "Collection" })
/** Not the copy of the one before, which still fades out. */
const dialog = ({ page }: App, name: string) =>
  page.locator(`dialog[open][aria-label="${name}"]`)
const cookie = (app: App, name: string) =>
  pane(app).getByRole("listitem").filter({ hasText: name })
async function openJar(app: App) {
  await app.page.keyboard.press("Meta+p")
  await expect(app.dialog("Search commands")).toBeVisible()
  await app.page.keyboard.insertText("cookies")
  await app.page.keyboard.press("Enter")
}
const id = async (app: App) =>
  /collection_id: (\S+)/.exec(await app.read("settings.yml"))![1]!

/** With the jar, which the other tests turn off. */
async function start(app: App) {
  await app.write("settings.yml", "schema_version: 2\nenvironment: local\n")
  await app.write(
    "ping.yml",
    "name: Ping\nmethod: GET\nurl: $base_url/cookies\n",
  )
  await app.page.reload()
  await expect(app.row("Ping")).toBeVisible()
}

async function add(app: App, values: Record<string, string>) {
  await app.button("New cookie").click()
  const form = dialog(app, "New cookie")
  for (const [name, value] of Object.entries(values))
    await form.getByLabel(name, { exact: true }).fill(value)
  await form.getByRole("button", { name: "Add" }).click()
  return form
}

test("adds, changes, filters, and deletes cookies with the mouse", async ({
  app,
  page,
}) => {
  await start(app)
  await openJar(app)
  await expect(pane(app)).toContainText("No cookies yet")

  // What noodle refuses shows in the form, which stays open.
  const form = await add(app, {
    Name: "session",
    Value: "abc",
    Domain: "https://api.shop.test",
  })
  await expect(form.getByRole("alert")).toContainText("must be a hostname")
  await form.getByLabel("Domain").fill("api.shop.test")
  await form.getByLabel("Expires").fill("2099-12-30 14:25")
  await form.getByText("HttpOnly").click()
  await form.getByRole("button", { name: "Add" }).click()
  await expect(form).toBeHidden()
  await expect(cookie(app, "session")).toContainText(
    "Path / · expires Dec 30, 2099 · HttpOnly",
  )
  await add(app, { Name: "theme", Value: "dark", Domain: "api.shop.test" })
  await add(app, { Name: "cart", Value: "42", Domain: "localhost" })
  await expect(pane(app).getByRole("listitem")).toHaveCount(3)

  await cookie(app, "theme").hover()
  await app.button("Edit theme").click()
  const edit = dialog(app, "Edit cookie")
  await edit.getByLabel("Name").fill("look")
  await app.choose("SameSite", "Strict", edit)
  await edit.getByRole("button", { name: "Save" }).click()
  await expect(cookie(app, "look")).toContainText("SameSite Strict")
  await expect(cookie(app, "theme")).toHaveCount(0)
  await expect(cookie(app, "look")).toBeFocused()

  await app.button("Filter cookies").click()
  await page.keyboard.insertText("SESS")
  await expect(pane(app)).toContainText("1 match")
  await expect(pane(app).getByRole("listitem")).toHaveCount(1)
  // It would seem to delete only the match.
  await expect(app.button("Clear the cookie jar")).toHaveCount(0)
  await app.button("Close filter").click()

  await pane(app).getByRole("heading", { name: "api.shop.test" }).hover()
  await app.button("Delete the cookies of api.shop.test").click()
  await expect(page.locator("dialog[open]")).toContainText("deletes 2 cookies")
  await page
    .locator("dialog[open]")
    .getByRole("button", { name: "Delete" })
    .click()
  await expect(pane(app).getByRole("listitem")).toHaveCount(1)
  await app.button("Clear the cookie jar").click()
  await page
    .locator("dialog[open]")
    .getByRole("button", { name: "Clear" })
    .click()
  await expect(pane(app)).toContainText("No cookies yet")
})

test("does the same with the keyboard", async ({ app, page }) => {
  await start(app)
  await openJar(app)
  await expect(app.button("New cookie")).toBeVisible()
  const create = async (name: string, domain: string) => {
    await page.keyboard.press("Meta+n")
    await expect(dialog(app, "New cookie")).toBeVisible()
    await page.keyboard.insertText(name)
    await page.keyboard.press("Tab")
    await page.keyboard.insertText("1")
    await page.keyboard.press("Tab")
    await page.keyboard.insertText(domain)
    await page.keyboard.press("Meta+s")
    await expect(cookie(app, name)).toBeFocused()
  }
  for (const name of ["one", "two", "three"]) await create(name, "a.test")
  await create("four", "b.test")

  // The switch is of no domain, so there is nothing to delete.
  await pane(app).locator(".setting", { hasText: "Cookie jar" }).focus()
  await page.keyboard.press("Control+w")
  await page.keyboard.press("ArrowDown")
  await expect(cookie(app, "one")).toBeFocused()
  await cookie(app, "four").focus()

  await page.keyboard.press("ArrowUp")
  await expect(cookie(app, "three")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(dialog(app, "Edit cookie").getByLabel("Name")).toHaveValue(
    "three",
  )
  await page.keyboard.press("Escape")
  await expect(cookie(app, "three")).toBeFocused()
  // The next one takes the place of a deleted one.
  await page.keyboard.press("Control+d")
  await expect(dialog(app, "Delete three?")).toBeVisible()
  await page.keyboard.press("y")
  await expect(cookie(app, "four")).toBeFocused()

  await page.keyboard.press("/")
  await page.keyboard.insertText("two")
  await expect(pane(app).getByRole("listitem")).toHaveCount(1)
  await page.keyboard.press("Enter")
  await expect(cookie(app, "two")).toBeFocused()
  await page.keyboard.press("/")
  await page.keyboard.press("Escape")
  await expect(pane(app).getByRole("listitem")).toHaveCount(3)
  await expect(
    page.getByRole("contentinfo", { name: "Shortcuts" }),
  ).toContainText("delete")
  await page.keyboard.press("Control+w")
  await expect(dialog(app, "Delete the cookies of a.test?")).toBeVisible()
  await page.keyboard.press("y")
  await expect(pane(app).getByRole("listitem")).toHaveCount(1)
  await page.keyboard.press("Control+Alt+w")
  await expect(dialog(app, "Clear the cookie jar?")).toBeVisible()
  await page.keyboard.press("y")
  await expect(pane(app)).toContainText("No cookies yet")
  // Outside the jar, the key makes a request again.
  await app.row("Ping").click()
  await page.keyboard.press("Meta+n")
  await expect(dialog(app, "New request")).toBeVisible()
})

test("shows the cookies of a response, and what is wrong with the jar", async ({
  app,
  page,
}) => {
  await start(app)
  await app.open("Ping")
  await app.button("Send").click()
  const tab = app.response().getByRole("button", { name: /^Cookies/ })
  await expect(tab.locator("small")).toHaveText("2")
  await tab.click()
  await expect(app.response().getByRole("listitem")).toHaveText([
    "id1",
    "themedark",
  ])
  await app.button("Open the cookie jar").click()
  await expect(cookie(app, "theme")).toContainText("dark")

  const file = join(jarFolder, `${await id(app)}.json`)
  await writeFile(file, "enc:v1:00:00:broken")
  await app.open("Ping")
  await app.button("Send").click()
  await expect(app.response().getByRole("status").last()).toContainText(
    "Sent without the cookie jar",
  )
  // A request without a response says it too.
  await app.write(
    "down.yml",
    "name: Down\nmethod: GET\nurl: http://localhost:1\n",
  )
  await page.reload()
  await app.open("Down")
  await app.button("Send").click()
  await expect(app.response().locator(".tabs small")).toHaveText(["1", "!"])
  await app
    .response()
    .getByRole("button", { name: /^Cookies/ })
    .click()
  await expect(app.response()).toContainText("Sent without the cookie jar")
  await app.button("Open the jar").click()
  await expect(pane(app).getByRole("alert")).toContainText(
    "The encrypted file could not be decrypted. Until this is solved",
  )
  await expect(app.button("New cookie")).toHaveCount(0)
  // A row hides its buttons until the mouse is over it; a card never does.
  await expect(app.button("Back up and reset").locator("..")).toHaveCSS(
    "opacity",
    "1",
  )
  await app.button("Back up and reset").click()
  await page
    .locator("dialog[open]")
    .getByRole("button", { name: "Reset" })
    .click()
  await expect(pane(app)).toContainText("No cookies yet")
  await expect(page.getByText("Backup saved to")).toBeVisible()
  const name = await id(app)
  const files = (await readdir(jarFolder)).filter((it) => it.startsWith(name))
  expect(files.length).toBeGreaterThan(1)

  await page.getByLabel("Cookie jar", { exact: true }).click()
  await expect(pane(app)).toContainText("The jar is off")
  await expect.poll(() => app.read("settings.yml")).toContain("enabled: false")
})

test("opens a cookie of a response", async ({ app, page }) => {
  await start(app)
  await openJar(app)
  const domain = new URL(app.api).hostname
  const form = await add(app, { Name: "id", Value: "0", Domain: domain })
  await expect(form).toBeHidden()
  await app.open("Ping")
  await app.button("Send").click()
  // The numbers of the tabs move them, and so a click that comes too early.
  await expect(app.response().locator(".tabs small")).toHaveCount(3)
  await app
    .response()
    .getByRole("button", { name: /^Cookies/ })
    .click()
  const rows = app.response().getByRole("listitem")
  await expect(rows).toHaveText(["id0 → 1", "themedark", "id0"])

  const id = rows.first().getByRole("button")
  await id.click()
  await expect(rows.first().getByRole("definition")).toHaveText([
    "0",
    "1",
    "/",
    "When the session ends",
  ])
  await id.click()
  await expect(rows.first().getByRole("definition")).toHaveCount(0)

  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("ArrowDown")
  const sent = rows.last().getByRole("button")
  await expect(sent).toBeFocused()
  await expect(
    page.getByRole("contentinfo", { name: "Shortcuts" }),
  ).toContainText("open")
  await page.keyboard.press("Enter")
  await expect(sent).toHaveAttribute("aria-expanded", "true")
  await expect(rows.last().getByRole("definition")).toHaveText("0")
})

test("reads the jar again when a request ends", async ({ app }) => {
  await start(app)
  await app.write(
    "live.yml",
    `name: Live
method: GET
url: $base_url/stream/events
scripts:
  post: |
    noodle.cookies.set({ name: "late", value: "1" })
`,
  )
  await app.page.reload()
  await app.open("Live")
  await app.button("Send").click()
  await expect(app.response()).toContainText("Receiving")
  await openJar(app)
  // The one of the response can be saved before the end; that of the script cannot.
  await expect(cookie(app, "late")).toBeHidden()
  app.endStream()
  await expect(cookie(app, "late")).toBeVisible()
})
