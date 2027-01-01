import type { Locator } from "@playwright/test"
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises"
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

test("previews themes in a list, which closes without the window", async ({
  app,
  page,
}) => {
  await openPage(app, "Appearance")
  const background = () =>
    page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const before = await background()
  const theme = page.getByRole("combobox", { name: "Theme" })
  const list = page.getByRole("listbox")
  await theme.click()
  await list.getByRole("option", { name: "dracula" }).hover()
  await expect.poll(background).not.toBe(before)
  await page.keyboard.press("Escape")
  await expect(list).toHaveCount(0)
  await expect(appWindow(app)).toBeVisible()
  await expect.poll(background).toBe(before)
  expect(await app.config()).not.toContain("dracula")

  await expect(theme).toBeFocused()
  await page.keyboard.press("Enter")
  // The list scrolls under the mouse, which does not take the choice back.
  await page.keyboard.press("End")
  await page.keyboard.press("d")
  await expect(list.getByRole("option", { name: "dracula" })).toBeFocused()
  await page.keyboard.press("Enter")
  await expect.poll(app.config).toContain("theme: dracula")
  await expect(theme).toHaveText("dracula")
  await expect.poll(background).not.toBe(before)

  await page.getByText("Side by side").click()
  await expect.poll(app.config).toContain("layout: side-by-side")
  await page.getByText("Stacked").click()
  await expect.poll(app.config).toContain("layout: stacked")
  await appWindow(app).getByRole("button", { name: "Close" }).click()
  await expect(appWindow(app)).toBeHidden()
})

test("shows the theme in light, dark, or like the computer", async ({
  app,
  page,
}) => {
  const background = () =>
    page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const dark = await background()
  await openPage(app, "Appearance")
  await page.getByText("Light", { exact: true }).click()
  await expect.poll(app.config).toContain("theme_mode: light")
  await expect.poll(background).not.toBe(dark)
  const light = await background()

  await page.keyboard.press("ArrowLeft")
  await expect.poll(app.config).toContain("theme_mode: system")
  await page.emulateMedia({ colorScheme: "dark" })
  await expect.poll(background).toBe(dark)
  await page.emulateMedia({ colorScheme: "light" })
  await expect.poll(background).toBe(light)
  await appWindow(app).getByRole("button", { name: "Close" }).click()

  await page.keyboard.press("Meta+p")
  await page.keyboard.type("theme mode")
  await page.keyboard.press("Enter")
  await page.keyboard.type("dark")
  await expect.poll(background).toBe(dark)
  await page.keyboard.press("Escape")
  await expect.poll(background).toBe(light)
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

test("goes back from the collection to what was open", async ({
  app,
  page,
}) => {
  await app.row("users").click()
  const folder = page.getByRole("main", { name: "users" })
  await expect(folder).toBeVisible()
  await page.keyboard.press("F6")
  await expect(collection(app)).toBeVisible()
  // In a text, Escape only ends the edit.
  const name = collection(app).getByLabel("Name", { exact: true })
  await name.click()
  await page.keyboard.type("Other")
  await page.keyboard.press("Escape")
  await expect(name).toHaveValue("")
  await expect(collection(app)).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(folder).toBeVisible()
  await expect(app.row("users")).toBeFocused()

  await app.open("Ping")
  await app.request().getByRole("button", { name: "Auth" }).click()
  await page.keyboard.press("F6")
  await page.keyboard.press("F5")
  // A first Escape clears the filter of the runner.
  await page.keyboard.press("/")
  await page.keyboard.type("list")
  await page.keyboard.press("Escape")
  await expect(page.getByLabel("Filter requests")).toHaveText(/^Filter by/)
  await page.keyboard.press("Escape")
  await expect(page.getByRole("main", { name: "Ping" })).toBeVisible()
  await expect(
    app.request().getByRole("button", { name: "Auth", pressed: true }),
  ).toBeVisible()
  await expect(app.row("Ping")).toBeFocused()
  // With the mouse, from the footer.
  await page.keyboard.press("F5")
  await page
    .getByRole("contentinfo", { name: "Shortcuts" })
    .getByRole("button", { name: "close" })
    .click()
  await expect(page.getByRole("main", { name: "Ping" })).toBeVisible()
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
  // A button with only an icon is a square.
  for (const name of ["Sidebar", "Runner", "Commands", "Send"]) {
    const button = page.getByRole("button", { name, exact: true })
    const box = await button.boundingBox()
    expect([name, box?.width]).toEqual([name, box?.height])
  }
  // Only the tooltips show them now.
  const tip = page.locator(".tooltip")
  await app.button("Send").hover()
  await expect(tip).toHaveText("Send⌘↵")
  await expect(tip.locator("kbd")).toBeVisible()
  await page.getByRole("button", { name: "Commands" }).hover()
  await expect(tip).toHaveText("Commands⌘P")
  await app.request().getByRole("button", { name: "Body", exact: true }).click()
  await app.choose("Body type", "JSON")
  await app.button("Format").hover()
  await expect(tip).toHaveText("Format⌥⌘F")
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("Ping")).toBeHidden()
  // The keys still work, and the mouse can still save.
  await app.url().click()
  await page.keyboard.press("End")
  await page.keyboard.type("2")
  await expect(app.unsaved("Ping")).toBeVisible()
  await page.getByRole("button", { name: "Commands" }).click()
  // The palette teaches the keys, so it always shows them.
  const save = page.getByRole("option", { name: "Save request" })
  await expect(save.locator("kbd")).toHaveText("⌘S")
  await expect(save.locator("kbd")).toBeVisible()
  await expect(
    page.getByRole("dialog").getByText("esc", { exact: true }),
  ).toBeVisible()
  await save.click()
  await expect(visibleKeys).toHaveCount(0)
  await expect.poll(() => app.read("ping.yml")).toContain("/ping2")
  // It can restore one row too.
  await page
    .getByRole("button", { name: "Settings", exact: true })
    .last()
    .click()
  const timeout = app.request().getByLabel("Timeout")
  await timeout.fill("7")
  await page.keyboard.press("Enter")
  await expect(app.unsaved("Ping")).toBeVisible()
  await page.getByRole("button", { name: "Commands" }).click()
  await page.getByRole("option", { name: "Remove or restore the row" }).click()
  await expect(app.unsaved("Ping")).toBeHidden()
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
  // One that only this app uses at the same time.
  await page.getByRole("button", { name: /^Next environment:/ }).click()
  await page.keyboard.press("s")
  await expect(pane(app, "Keyboard")).toContainText(
    'Already used by "Variable: plain or secret"',
  )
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

test("asks before it closes while a setting waits to be saved", async ({
  app,
  page,
}) => {
  await openTab(app, "Certificates")
  const verify = page.getByRole("switch", { name: "Verify TLS" })
  await expect(verify).toBeChecked()
  const asks = (clicks: number) =>
    verify.evaluate(async (element, clicks) => {
      for (let i = 0; i < clicks; i++) (element as HTMLElement).click()
      await null // The page updates after the click.
      return !dispatchEvent(new Event("beforeunload", { cancelable: true }))
    }, clicks)
  expect(await asks(0)).toBe(false)
  expect(await asks(1)).toBe(true)
  await expect.poll(() => asks(0)).toBe(false)
  expect(await app.read("settings.yml")).toContain("verify: false")

  // One that applies at once waits too.
  await openPage(app, "Behavior")
  const format = page.getByRole("switch", { name: "Format on save" })
  const asked = await format.evaluate(async (element) => {
    ;(element as HTMLElement).click()
    await null
    return !dispatchEvent(new Event("beforeunload", { cancelable: true }))
  })
  expect(asked).toBe(true)
  await expect.poll(() => asks(0)).toBe(false)
  expect(await app.config()).toContain("format_on_save: true")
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

test("never changes another certificate after a change on disk", async ({
  app,
  page,
}) => {
  const settings = () => app.read("settings.yml")
  const base = await settings()
  const saveOnDisk = async (...hosts: string[]) => {
    const list = hosts.map(
      (host) =>
        `    - host: ${host}\n      cert_file: a.pem\n      key_file: a.key\n`,
    )
    await app.write(
      "settings.yml",
      `${base}tls:\n  client_certificates:\n${list.join("")}`,
    )
    await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  }
  await saveOnDisk("a.test")
  await openTab(app, "Certificates")
  const host = (at: number) => page.getByLabel("Host", { exact: true }).nth(at)
  await host(0).fill("b.test")
  await page.keyboard.press("Tab")
  await expect.poll(settings).toContain("host: b.test")
  // One like the older one comes back beside it.
  await saveOnDisk("b.test", "a.test")
  await expect(host(1)).toHaveValue("a.test")
  await page.getByRole("button", { name: "Remove a.test" }).click()
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click()
  await expect.poll(settings).not.toContain("host: a.test")
  expect(await settings()).toContain("host: b.test")
  // And in its place.
  await saveOnDisk("a.test")
  await expect(host(0)).toHaveValue("a.test")
  await host(0).fill("c.test")
  await page.keyboard.press("Tab")
  await expect.poll(settings).toContain("host: c.test")
})

test("keeps the last value while an earlier one is being saved", async ({
  app,
  page,
}) => {
  /** All at once, before the first save is done. */
  const type = (label: string, ...values: (string | string[])[]) =>
    page.evaluate(
      async ({ label, values }) => {
        const { set } = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )!
        for (const value of values) {
          if (typeof value !== "string") {
            for (const tab of value) {
              const tabs =
                document.querySelectorAll<HTMLElement>(".tabs button")
              ;[...tabs].find((it) => it.textContent!.startsWith(tab))!.click()
              await null
            }
            continue
          }
          const input = [...document.querySelectorAll("input")].find(
            (it) =>
              it.ariaLabel === label || it.labels?.[0]?.textContent === label,
          )!
          input.focus()
          set!.call(input, value)
          input.dispatchEvent(new Event("input", { bubbles: true }))
          await null
          input.blur()
          await null
        }
      },
      { label, values },
    )
  const settings = () => app.read("settings.yml")
  await openTab(app, "General")
  const name = collection(app).getByLabel("Name", { exact: true })
  await name.fill("First")
  await page.keyboard.press("Enter")
  await expect.poll(settings).toContain("name: First")
  await type("Name", "Second", "First")
  await expect
    .poll(() =>
      page.evaluate(() =>
        dispatchEvent(new Event("beforeunload", { cancelable: true })),
      ),
    )
    .toBe(true) // Nothing waits to be saved.
  expect(await settings()).toContain("name: First")
  await expect(name).toHaveValue("First")

  // Another tab in between forgets nothing either.
  await openTab(app, "Certificates")
  await expect(page.getByPlaceholder("Add host")).toBeVisible()
  await type("Host", "a.test", ["Proxy", "Certificates"], "b.test")
  await expect.poll(settings).toContain("host: b.test")
  expect(await settings()).not.toContain("host: a.test")
})

test("opens the settings of the app without the folder of the collection", async ({
  app,
  page,
}) => {
  await rename(app.dir, `${app.dir}-moved`)
  await openPage(app, "Collections")
  await expect(page.getByLabel("Add a collection")).toBeVisible()
  await page.getByRole("button", { name: /^Remove.*shop/ }).click()
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Remove" })
    .last()
    .click()
  await expect.poll(app.config).not.toContain(`${app.dir}"`)
})

test("shows the version and opens the links of About", async ({
  app,
  page,
}) => {
  await page.keyboard.press("F4")
  const rows = appWindow(app).getByRole("navigation").getByRole("button")
  const bottom = async () => {
    const nav = (await appWindow(app).getByRole("navigation").boundingBox())!
    const last = (await rows.last().boundingBox())!
    return nav.y + nav.height - (last.y + last.height)
  }
  await expect(rows.last()).toHaveText("About")
  expect(await bottom()).toBeLessThan(20)
  await rows.nth(-2).click()
  await page.keyboard.press("ArrowDown")
  await expect(pane(app, "About")).toContainText(/Version \d+\.\d+\.\d+/)

  const opened = join(process.env.NOODLE_E2E_HOME!, "opened.txt")
  const address = () => readFile(opened, "utf8").catch(() => "")
  const link = (name: string) =>
    pane(app, "About").getByRole("button", { name, exact: true })
  await link("Docs").click()
  await expect.poll(address).toMatch(/ https:\/\/noodlerest\.dev\/docs\/$/)

  await rows.last().focus()
  await page.keyboard.press("Tab")
  await expect(link("Check for updates")).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(link("GitHub")).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("ArrowDown")
  await expect(link("Website")).toBeFocused()
  await page.keyboard.press("ArrowUp")
  await expect(link("Releases")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect
    .poll(address)
    .toMatch(/ https:\/\/github\.com\/noodle-rest\/noodle\/releases$/)
})

test("switches what the app shows from the command palette", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  await app.button("Send").click()
  await expect(app.response()).toContainText("200 OK")
  const run = async (command: string) => {
    await page.keyboard.press("Meta+p")
    await page.getByRole("combobox", { name: "Search commands" }).fill(command)
    await page.getByRole("option", { name: command }).click()
  }
  const mark = app.row("Ping").getByLabel("Last status 200")
  await run("Show last status in the list")
  await expect(mark).toBeVisible()
  await run("Hide last status in the list")
  await expect(mark).toHaveCount(0)
  await run("Show Git changes in the list")
  await expect.poll(app.config).toContain("gui_git_changes: true")
  const footer = page.getByRole("contentinfo", { name: "Shortcuts" })
  await run("Hide shortcuts")
  await expect(footer).toBeHidden()
  await run("Show shortcuts")
  await expect(footer).toBeVisible()
})

test("wraps long lines in every editor", async ({ app, page }) => {
  await app.write(
    "long.yml",
    `name: Long\nmethod: POST\nurl: $base_url/users.json\nbody_type: json\nbody: '{"a": "${"word ".repeat(80)}"}'\n`,
  )
  await page.reload()
  await app.open("Long")
  await app.request().getByRole("button", { name: /^Body/ }).click()
  await app.button("Send").click()
  await expect(app.response()).toContainText("Ada writes.")
  const overflows = (pane: Locator) =>
    pane
      .locator(".cm-scroller")
      .evaluate((it) => it.scrollWidth > it.clientWidth)
  const expectOverflow = async (expected: boolean) => {
    await expect.poll(() => overflows(app.request())).toBe(expected)
    await expect.poll(() => overflows(app.response())).toBe(expected)
  }
  await expectOverflow(true)
  const run = async (command: string) => {
    await page.keyboard.press("Meta+p")
    await page.getByRole("option", { name: command, exact: true }).click()
  }
  await run("Wrap long lines")
  await expectOverflow(false)
  await expect.poll(app.config).toContain("gui_wrap_lines: true")
  // An editor that opens later wraps them too.
  await page.keyboard.press("Meta+Alt+e")
  await expect(
    app.request().getByRole("textbox", { name: "YAML" }),
  ).toBeVisible()
  await expectOverflow(false)
  await openPage(app, "Appearance")
  const wrap = page.getByRole("switch", { name: "Wrap long lines" })
  await expect(wrap).toBeChecked()
  await page.keyboard.press("Escape")
  // A line that would stop the editor for seconds stays as it is.
  await page.keyboard.press("Meta+Alt+e")
  await app.fillUrl("$base_url/large.json")
  await app.button("Send").click()
  await app.response().getByRole("button", { name: "Show raw response" }).click()
  await expect.poll(() => overflows(app.response())).toBe(true)
  await expect.poll(() => overflows(app.request())).toBe(false)
  await openPage(app, "Appearance")
  await wrap.click()
  await expectOverflow(true)
})

test("opens the folders in the chosen external editor", async ({
  app,
  page,
}) => {
  const home = process.env.NOODLE_E2E_HOME!
  const opened = () =>
    readFile(join(home, "opened.txt"), "utf8").catch(() => "")
  const run = async (command: string) => {
    await page.keyboard.press("Meta+p")
    await page.getByRole("combobox", { name: "Search commands" }).fill(command)
    await page.keyboard.press("Enter")
  }
  const choose = async (editor: string) => {
    await openPage(app, "Behavior")
    const list = page.getByRole("combobox", { name: "External editor" })
    await list.click()
    await page.getByRole("option", { name: editor }).click()
    await expect(list).toContainText(editor)
    await page.keyboard.press("F4")
    await expect(appWindow(app)).toHaveCount(0)
  }
  await choose("Visual Studio Code")
  await run("Open collection in editor")
  await expect.poll(opened).toBe(`code ${app.dir}`)
  await choose("Zed")
  await run("Open settings in editor")
  await expect.poll(opened).toBe(`zed ${join(home, ".config/noodle")}`)
})

test("changes the size of the text, and not that of the panes", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  const size = () =>
    app
      .url()
      .evaluate((url) => Number.parseFloat(getComputedStyle(url).fontSize))
  const width = async () =>
    (await page.getByRole("complementary").boundingBox())!.width
  const [before, sidebar] = [await size(), await width()]
  await openPage(app, "Appearance")
  const larger = pane(app, "Appearance").getByRole("button", { name: "Larger" })
  await larger.click()
  await expect(pane(app, "Appearance")).toContainText("15 px")
  await expect.poll(app.config).toContain("gui_font_size: 15")
  // The keys work over the window too, up to the limit.
  for (let times = 0; times < 4; times++) await page.keyboard.press("Meta+=")
  await expect(pane(app, "Appearance")).toContainText("18 px")
  await expect(larger).toBeDisabled()
  await expect.poll(app.config).toContain("gui_font_size: 18")
  await page.keyboard.press("Escape")
  expect(await size()).toBeCloseTo((before * 18) / 14, 0)
  expect(await width()).toBe(sidebar)
  await page.reload()
  await expect(app.row("Ping")).toBeVisible()
  await page.keyboard.press("Meta+-")
  await expect.poll(app.config).toContain("gui_font_size: 17")
})

test("updates the app, but asks about unsaved changes first", async ({
  app,
  page,
}) => {
  const update = (name: string) =>
    pane(app, "About").getByRole("button", { name, exact: true })
  await app.open("Ping")
  await openPage(app, "About")
  await update("Check for updates").click()
  await expect(page.locator(".notice")).toContainText(
    "This is the latest version",
  )
  await page.keyboard.press("Escape")

  // The browser shell takes this for the newer version.
  await page.evaluate(() => localStorage.setItem("noodle-update", "9.9.9"))
  await page.reload()
  const found = page.getByRole("banner").getByRole("button", { name: "Update" })
  await expect(found).toBeVisible()
  await app.open("Ping")
  await app.url().click()
  await page.keyboard.insertText("x")
  await expect(app.unsaved("Ping")).toBeVisible()
  await found.click()
  await update("Update to 9.9.9").click()
  await update("Restart to update to 9.9.9").click()
  const question = app.dialog("Restart without saving?")
  await expect(question).toContainText("Ping")
  await question.getByRole("button", { name: "Cancel" }).click()
  await expect(app.unsaved("Ping")).toHaveCount(1)

  // One that fails can be tried again, without another download.
  const problem = (text: string) =>
    page.evaluate(
      (it) => localStorage.setItem("noodle-update-problem", it),
      text,
    )
  await problem("it needs the password")
  await update("Restart to update to 9.9.9").click()
  await question.getByRole("button", { name: "Restart" }).click()
  await expect(page.locator(".notice")).toContainText(
    "Could not install it: it needs the password",
  )
  await problem("")

  await page.evaluate(() =>
    addEventListener("pagehide", () => {
      const open = [...document.querySelectorAll("dialog")]
      localStorage.setItem("inert", `${open.map((it) => it.inert)}`)
    }),
  )
  await update("Restart to update to 9.9.9").click()
  await question.getByRole("button", { name: "Restart" }).click()
  // Nobody could change the settings meanwhile.
  const inert = () => page.evaluate(() => localStorage.getItem("inert"))
  await expect.poll(inert).toMatch(/^true(,true)*$/)
  // The new one starts without a question, and finds nothing newer.
  await expect(app.unsaved("Ping")).toHaveCount(0)
  await expect(found).toHaveCount(0)
  expect(await page.evaluate(() => localStorage.getItem("noodle-update"))).toBe(
    null,
  )
})

test("shows what is new after an update, until it is opened or dismissed", async ({
  app,
  page,
}) => {
  const news = page
    .getByRole("banner")
    .getByRole("button", { name: /^See what's new in \d/ })
  const seen = () => page.evaluate(() => localStorage.getItem("noodle-news"))
  const updateFrom = async (version: string) => {
    await page.evaluate(
      (version) => localStorage.setItem("noodle-news", version),
      version,
    )
    await page.reload()
  }
  // The first version of someone has no news.
  await app.open("Ping")
  const version = await seen()
  expect(version).toMatch(/^\d/)
  await expect(news).toHaveCount(0)

  await updateFrom("0.0.1")
  await news.click()
  await expect
    .poll(() =>
      readFile(join(process.env.NOODLE_E2E_HOME!, "opened.txt"), "utf8").catch(
        () => "",
      ),
    )
    .toContain(
      `https://noodlerest.dev/blog/noodle-${version!.replaceAll(".", "-")}/`,
    )
  await expect(news).toHaveCount(0)
  expect(await seen()).toBe(version)

  await updateFrom("0.0.1")
  await page.getByRole("button", { name: "Dismiss" }).click()
  await expect(news).toHaveCount(0)
  await page.reload()
  await expect(app.row("Ping")).toBeVisible()
  await expect(news).toHaveCount(0)

  // A newer version comes first.
  await page.evaluate(() => localStorage.setItem("noodle-update", "9.9.9"))
  await updateFrom("0.0.1")
  await expect(
    page.getByRole("banner").getByRole("button", { name: "Update" }),
  ).toBeVisible()
  await expect(news).toHaveCount(0)
})
