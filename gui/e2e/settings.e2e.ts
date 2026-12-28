import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { expect, test, type App } from "./app"

// No proxy login or passphrase here: they would go to the keychain of the user.
const keybinds = join(
  process.env.NOODLE_E2E_HOME!,
  ".config/noodle/keybinds.yml",
)
test.afterEach(() => rm(keybinds, { force: true }))

const pane = ({ page }: App, name: string) =>
  page.getByRole("main").getByRole("region", { name, exact: true })
async function openPage(app: App, name: string, index = 0) {
  await app.row(name).nth(index).click()
  await expect(pane(app, name)).toBeVisible()
}

test("opens from the title bar and closes with the keyboard", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  await page
    .getByRole("banner")
    .getByRole("button", { name: "Settings" })
    .click()
  await expect(pane(app, "Appearance")).toBeVisible()
  await expect(app.row("Ping")).toBeHidden()
  await page.keyboard.press("Escape")
  await expect(app.url()).toBeVisible()
  await page.keyboard.press("F4")
  // The arrows open the pages, and Space turns a setting on.
  await page.keyboard.press("ArrowDown")
  await expect(pane(app, "Behavior")).toBeVisible()
  await page.keyboard.press("Tab")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Space")
  await expect(page.getByLabel("Format on save")).toBeChecked()
  await expect.poll(app.config).toContain("format_on_save: true")
  await page.keyboard.press("F4")
  await expect(app.url()).toBeVisible()
})

test("saves a text when it loses the focus, and Escape restores it", async ({
  app,
  page,
}) => {
  await page.keyboard.press("F4")
  await openPage(app, "General")
  const name = page.getByLabel("Name", { exact: true })
  await name.fill("Shop API")
  await page.keyboard.press("Enter")
  await expect.poll(() => app.read("settings.yml")).toContain("name: Shop API")
  await expect(page.getByRole("complementary")).toContainText("Shop API")
  await name.fill("Other")
  await page.keyboard.press("Escape")
  await expect(name).toHaveValue("Shop API")
  // Also when the page closes while the text has the focus.
  await page.getByLabel("Timeline entries").fill("7")
  await page.keyboard.press("F4")
  await expect
    .poll(() => app.read("settings.yml"))
    .toContain("timeline_max_entries: 7")
  expect(await app.read("settings.yml")).toContain("name: Shop API")
})

test("keeps a value that is refused, with the reason", async ({
  app,
  page,
}) => {
  await page.keyboard.press("F4")
  await openPage(app, "General")
  const entries = page.getByLabel("Timeline entries")
  await entries.fill("many")
  await page.keyboard.press("Enter")
  await expect(pane(app, "General")).toContainText("Enter a whole number")
  await expect(entries).toHaveValue("many")
  await entries.fill("3")
  await page.keyboard.press("Enter")
  await expect(pane(app, "General")).not.toContainText("Enter a whole number")
  await expect
    .poll(() => app.read("settings.yml"))
    .toContain("timeline_max_entries: 3")
})

test("saves the auth and the scripts of a collection", async ({
  app,
  page,
}) => {
  await page.keyboard.press("F4")
  await openPage(app, "Auth")
  await app.choose("Auth type", "Bearer Token")
  await expect.poll(() => app.read("settings.yml")).toContain("type: bearer")
  await openPage(app, "Scripts")
  await page.getByRole("button", { name: "Tests" }).click()
  await pane(app, "Scripts").locator(".cm-content").click()
  await page.keyboard.type("const a = 1")
  await openPage(app, "General")
  await expect.poll(() => app.read("settings.yml")).toContain("const a = 1")
})

test("changes a key, and resets it", async ({ app, page }) => {
  await page.keyboard.press("F4")
  await openPage(app, "Keyboard")
  const key = page.getByRole("button", { name: /^Change theme:/ })
  await key.click()
  await page.keyboard.press("F9")
  await expect(key).toContainText("F9")
  expect(await readFile(keybinds, "utf8")).toContain("theme_picker: f9")
  // One that another action has.
  await key.click()
  await page.keyboard.press("F3")
  await expect(pane(app, "Keyboard")).toContainText("Already used by")
  await expect(key).toContainText("F9")
  await page.keyboard.press("F9")
  await expect(page.getByRole("dialog")).toBeVisible()
  await page.keyboard.press("Escape")
  await page.getByRole("button", { name: "Reset Change theme" }).click()
  await expect(key).toContainText("T")
})

test("adds, moves, and removes a collection", async ({ app, page }) => {
  const added = join(app.dir, "../third")
  await mkdir(added)
  await writeFile(join(added, "settings.yml"), "schema_version: 2\n")
  await page.keyboard.press("F4")
  await openPage(app, "Collections")
  await page.getByRole("textbox", { name: "Add a collection" }).fill(added)
  // The first Enter takes the folder from the completion list.
  await page.getByRole("option", { name: "third" }).waitFor()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("listbox")).toBeHidden()
  await page.keyboard.press("Enter")
  await expect.poll(app.config).toContain("third")
  await page.getByRole("button", { name: "Move third up" }).click()
  await expect.poll(app.config).toMatch(/third[^]*blog/)
  await page.getByRole("button", { name: "Remove third from" }).click()
  await app
    .dialog(/^Remove third/)
    .getByRole("button", { name: "Remove" })
    .click()
  await expect.poll(app.config).not.toContain("third")
  await expect(app.row("Collections")).toBeVisible()
})

test("adds a client certificate with its first field", async ({
  app,
  page,
}) => {
  await page.keyboard.press("F4")
  await openPage(app, "Certificates")
  await page.getByRole("switch", { name: "Verify TLS" }).click()
  await expect.poll(() => app.read("settings.yml")).toContain("verify: false")
  await page.getByRole("button", { name: "Add a client certificate" }).click()
  await page.getByLabel("Host").fill("api.example.com")
  await page.keyboard.press("Enter")
  await expect
    .poll(() => app.read("settings.yml"))
    .toContain("host: api.example.com")
  // The row keeps the focus, so the keyboard goes on from there.
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("Meta+d")
  await app
    .dialog("Remove the certificate for api.example.com?")
    .getByRole("button", { name: "Remove" })
    .click()
  await expect
    .poll(() => app.read("settings.yml"))
    .not.toContain("api.example.com")
})
