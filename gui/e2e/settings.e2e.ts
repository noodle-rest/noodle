import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { expect, test, type App } from "./app"

// No proxy login or passphrase here: they would go to the keychain of the user.
const keybinds = join(
  process.env.NOODLE_E2E_HOME!,
  ".config/noodle/keybinds.yml",
)
test.afterEach(() => rm(keybinds, { force: true }))

const appWindow = ({ page }: App) =>
  page.getByRole("dialog", { name: "Settings" })
/** The open page of the window. */
const pane = (app: App, name: string) =>
  appWindow(app).getByRole("region", { name, exact: true })
async function openPage(app: App, name: string) {
  await app.page.keyboard.press("F4")
  await appWindow(app).getByRole("button", { name, exact: true }).click()
  await expect(pane(app, name)).toBeVisible()
}
const collectionButton = ({ page }: App) =>
  page.getByRole("button", { name: "Collection settings" })
const collection = ({ page }: App) =>
  page.getByRole("region", { name: "Collection" })
async function openTab(app: App, name: string) {
  if (!(await collection(app).isVisible())) await collectionButton(app).click()
  await collection(app)
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .click()
}

test("opens over the request, and closes with the keyboard", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  await page
    .getByRole("banner")
    .getByRole("button", { name: "Settings", exact: true })
    .click()
  await expect(pane(app, "Appearance")).toBeVisible()
  await expect(app.url()).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(appWindow(app)).toBeHidden()
  await page.keyboard.press("F4")
  // The arrows open the pages, and Space turns a setting on.
  await page.keyboard.press("ArrowDown")
  await expect(pane(app, "Behavior")).toBeVisible()
  await page.keyboard.press("Tab")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Space")
  await expect(page.getByLabel("Format on save")).toBeChecked()
  await expect.poll(app.config).toContain("format_on_save: true")
  // The keys of the page behind it do nothing.
  await page.keyboard.press("Meta+n")
  await expect(page.getByRole("dialog")).toHaveCount(1)
  await page.keyboard.press("F4")
  await expect(appWindow(app)).toBeHidden()
  await app.row("Ping").focus()
  await page.keyboard.press("ArrowUp")
  await expect(app.row("Ping")).not.toBeFocused()
})

test("keeps the window open while a list or the themes close", async ({
  app,
  page,
}) => {
  await openPage(app, "Appearance")
  await page.getByRole("button", { name: "Theme" }).click()
  await expect(page.getByRole("dialog")).toHaveCount(2)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(1)
  await page.getByText("Side by side").click()
  await expect.poll(app.config).toContain("layout: side-by-side")
  await page.getByText("Stacked").click()
  await expect.poll(app.config).toContain("layout: stacked")
  await appWindow(app).getByRole("button", { name: "Close" }).click()
  await expect(appWindow(app)).toBeHidden()
})

test("opens the collection from its button and with its key", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  await collectionButton(app).click()
  await expect(collection(app)).toBeVisible()
  await expect(collectionButton(app)).toHaveAttribute("aria-pressed", "true")
  await page.keyboard.press("ArrowRight")
  await expect(
    collection(app).getByRole("button", { name: "Auth", pressed: true }),
  ).toBeVisible()
  // The environments cover it, and it comes back after them.
  await page.keyboard.press("F3")
  await expect(collection(app)).toBeHidden()
  await page.keyboard.press("Escape")
  await expect(collection(app)).toBeVisible()
  await app.open("Ping")
  await expect(collection(app)).toBeHidden()
  // Its key works in the environments too.
  await page.keyboard.press("F6")
  await expect(collection(app)).toBeVisible()
  await page.keyboard.press("F3")
  await expect(collection(app)).toBeHidden()
  await page.keyboard.press("F6")
  await expect(collection(app)).toBeVisible()
})

test("hides the shortcuts and the footer, and shows them again", async ({
  app,
  page,
}) => {
  const footer = page.getByRole("contentinfo", { name: "Shortcuts" })
  const visibleKeys = page.locator("kbd:visible")
  await app.open("Ping")
  await expect(footer).toBeVisible()
  await openPage(app, "Appearance")
  const show = page.getByRole("switch", { name: "Show shortcuts" })
  await expect(show).toBeChecked()
  await show.click()
  await expect.poll(app.config).toContain("gui_shortcuts: false")
  await expect(footer).toBeHidden()
  // Where the keys are changed, they stay.
  await appWindow(app).getByRole("button", { name: "Keyboard" }).click()
  await expect(visibleKeys.first()).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(visibleKeys).toHaveCount(0)
  await page.reload()
  await app.open("Ping")
  await expect(visibleKeys).toHaveCount(0)
  // The keys still work, and the mouse can still save.
  await app.url().click()
  await page.keyboard.press("End")
  await page.keyboard.type("2")
  await expect(app.unsaved("Ping")).toBeVisible()
  await page.getByRole("button", { name: "Commands" }).click()
  await expect(visibleKeys).toHaveCount(0)
  await page.getByRole("option", { name: "Save request" }).click()
  await expect.poll(() => app.read("ping.yml")).toContain("/ping2")
  await page.keyboard.press("F1")
  await expect(app.dialog("Keyboard shortcuts")).toBeVisible()
  await expect(visibleKeys.first()).toBeVisible()
  await page.keyboard.press("Escape")
  await openPage(app, "Appearance")
  await show.click()
  await expect(footer).toBeVisible()
  await expect.poll(app.config).not.toContain("gui_shortcuts: false")
})

test("saves a text when it loses the focus, and Escape restores it", async ({
  app,
  page,
}) => {
  await openTab(app, "General")
  const name = page.getByLabel("Name", { exact: true })
  await name.fill("Shop API")
  await page.keyboard.press("Enter")
  await expect.poll(() => app.read("settings.yml")).toContain("name: Shop API")
  await expect(
    page.getByRole("button", { name: "Collection: Shop API" }),
  ).toBeVisible()
  await name.fill("Other")
  await page.keyboard.press("Escape")
  await expect(name).toHaveValue("Shop API")
  // Also when a request opens while the text has the focus.
  await page.getByLabel("Timeline entries").fill("7")
  await app.open("Ping")
  await expect
    .poll(() => app.read("settings.yml"))
    .toContain("timeline_max_entries: 7")
  expect(await app.read("settings.yml")).toContain("name: Shop API")
})

test("keeps a value that is refused, with the reason", async ({
  app,
  page,
}) => {
  await openTab(app, "General")
  const entries = page.getByLabel("Timeline entries")
  await entries.fill("many")
  await page.keyboard.press("Enter")
  await expect(collection(app)).toContainText("Enter a whole number")
  await expect(entries).toHaveValue("many")
  await entries.fill("3")
  await page.keyboard.press("Enter")
  await expect(collection(app)).not.toContainText("Enter a whole number")
  await expect
    .poll(() => app.read("settings.yml"))
    .toContain("timeline_max_entries: 3")
})

test("saves the auth and the scripts of a collection", async ({
  app,
  page,
}) => {
  await openTab(app, "Auth")
  await app.choose("Auth type", "Bearer Token")
  await expect.poll(() => app.read("settings.yml")).toContain("type: bearer")
  await openTab(app, "Tests")
  await collection(app).locator(".cm-content").click()
  await page.keyboard.type("const a = 1")
  await openTab(app, "General")
  await expect.poll(() => app.read("settings.yml")).toContain("const a = 1")
})

test("changes a key, and resets it", async ({ app, page }) => {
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
  await page.getByRole("button", { name: "Reset Change theme" }).click()
  await expect(key).toContainText("T")
})

test("adds, moves, and removes a collection", async ({ app, page }) => {
  const added = join(app.dir, "../third")
  await mkdir(added)
  await writeFile(join(added, "settings.yml"), "schema_version: 2\n")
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
  await expect(pane(app, "Collections")).toBeVisible()
})

test("adds a client certificate in the last row", async ({ app, page }) => {
  const settings = () => app.read("settings.yml")
  await openTab(app, "Certificates")
  await page.getByRole("switch", { name: "Verify TLS" }).click()
  await expect.poll(settings).toContain("verify: false")
  await page.getByPlaceholder("Add host").fill("api.example.com:8443")
  // On to the next text before the first one is saved.
  await page.keyboard.press("Tab")
  await page.keyboard.type("client.pem")
  await page.keyboard.press("Enter")
  await expect.poll(settings).toContain("port: 8443")
  await expect.poll(settings).toContain("cert_file: client.pem")
  await expect(collection(app)).toContainText("Needs a private key")
  expect(await settings()).toContain("enabled: false")
  const key = page.getByLabel("Private key").first()
  await key.click()
  await page.keyboard.type("client.key")
  await page.keyboard.press("Enter")
  const use = page.getByRole("checkbox", { name: "Use api.example.com" })
  await expect(use).toBeEnabled()
  await expect(use).toBeChecked()
  await expect(collection(app)).not.toContainText("Needs")
  // The row keeps the focus, so the keyboard goes on from there.
  await page.keyboard.press("Space")
  await expect.poll(settings).toContain("enabled: false")
  // Without the port, it is gone from the file too.
  const host = page.getByLabel("Host", { exact: true }).first()
  await host.fill("api.example.com")
  await page.keyboard.press("Enter")
  await expect.poll(settings).not.toContain("port: 8443")
  await page.getByPlaceholder("Add host").fill("b.example.com")
  await page.keyboard.press("Enter")
  await expect.poll(settings).toContain("host: b.example.com")
  await host.focus()
  await page.keyboard.press("Escape")
  await page.keyboard.press("Meta+d")
  await app
    .dialog("Remove the certificate for api.example.com?")
    .getByRole("button", { name: "Remove" })
    .click()
  await expect.poll(settings).not.toContain("host: api.example.com")
  await expect(host).toHaveValue("b.example.com")
  expect(await settings()).toContain("host: b.example.com")
})
