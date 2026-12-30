import { mkdir, rm, stat, writeFile } from "node:fs/promises"
import { join } from "node:path"
import type { Page } from "@playwright/test"
import { configFile, expect, test, type App } from "./app"

const name = (page: Page) => page.getByLabel("Environment name")
const value = (page: Page) =>
  page.getByRole("region", { name: "Variables" }).getByLabel("Value").first()
async function openEditor({ page }: App) {
  await page.keyboard.press("F3")
  await expect(name(page)).toHaveValue("local")
}

test("switches the environment that requests use", async ({ app, page }) => {
  await app.open("Ping")
  await page.getByRole("button", { name: "Environment: local" }).click()
  await page.getByRole("option", { name: "staging" }).click()
  await app.button("Send").click()
  await expect(app.response().getByLabel("Response body")).toContainText(
    "/staging/ping",
  )
  // The terminal app opens with it too.
  await expect
    .poll(() => app.read("settings.yml"))
    .toContain("environment: staging")
})

test("changes a variable, which the next request uses", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  await openEditor(app)
  await value(page).fill(`${app.api}/v2`)
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("local")).toBeHidden()
  expect(await app.read(".environments/local.env")).toContain("/v2")
  await app.row("local").click()
  await page.keyboard.press("Escape")
  await app.button("Send").click()
  await expect(app.response().getByLabel("Response body")).toContainText(
    "/v2/ping",
  )
})

test("names a color as it looks, also after the computer changes", async ({
  app,
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" })
  await writeFile(
    configFile,
    `${await app.config()}theme: rosepine\ntheme_mode: system\n`,
  )
  await page.reload()
  await app.open("Ping")
  await openEditor(app)
  const color = page.getByRole("combobox", { name: "Color" })
  await color.click()
  await page.getByRole("option", { name: "Teal", exact: true }).click()
  await expect(color).toHaveText("Teal")
  await page.emulateMedia({ colorScheme: "light" })
  await expect(color).toHaveText("Blue")
})

test("asks before leaving with unsaved changes", async ({ app, page }) => {
  await openEditor(app)
  await value(page).fill("changed")
  await app.row("staging").click()
  await page.keyboard.press("n")
  await expect(name(page)).toHaveValue("local")
  await expect(value(page)).toHaveValue("changed")
  await app.row("staging").click()
  await page.keyboard.press("y")
  await expect(name(page)).toHaveValue("staging")
  await app.row("local").click()
  await expect(value(page)).toHaveValue(app.api)
})

test("asks when the file changed on disk", async ({ app, page }) => {
  await openEditor(app)
  await value(page).fill("mine")
  await app.write(".environments/local.env", "base_url=theirs\n")
  await page.keyboard.press("Meta+s")
  const dialog = app.dialog("This environment changed on disk")
  await expect(dialog).toBeVisible()
  expect(await app.read(".environments/local.env")).toContain("theirs")
  await page.keyboard.press("y")
  await expect(dialog).toBeHidden()
  await expect(app.unsaved("local")).toBeHidden()
  expect(await app.read(".environments/local.env")).toContain("mine")
})

test("creates, renames, and deletes an environment", async ({ app, page }) => {
  await openEditor(app)
  await app.row("New environment").click()
  await page.keyboard.type("test")
  await page.keyboard.press("Enter")
  await expect(name(page)).toHaveValue("test")
  await name(page).fill("qa")
  await page.keyboard.press("Meta+s")
  await expect(app.row("qa")).toBeVisible()
  await expect(app.row("test")).toBeHidden()
  await app.read(".environments/qa.env")

  await app.row("qa").click({ button: "right" })
  await page.getByRole("menuitem", { name: "Delete" }).click()
  await page.keyboard.press("y")
  await expect(app.row("qa")).toBeHidden()
  await expect(stat(join(app.dir, ".environments/qa.env"))).rejects.toThrow()
})

test("opens the editor from the environment picker, with the mouse and the keyboard", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  const picker = page.getByRole("dialog", { name: "Switch environment" })
  const search = picker.getByRole("combobox")
  const edit = picker.getByRole("button", { name: "Edit environments" })
  const chosen = picker.getByRole("option", { selected: true })
  const back = async () => {
    await expect(name(page)).toHaveValue("local")
    await page.keyboard.press("Meta+p")
    await page.keyboard.type("close env")
    await page.keyboard.press("Enter")
    await expect(app.url()).toBeVisible()
    // Its copy still fades out.
    await expect(picker).toHaveCount(0)
  }
  for (const open of [
    () => edit.click(),
    // Also while a search has no results.
    async () => {
      await page.keyboard.type("nothing")
      await page.keyboard.press("F3")
    },
    async () => {
      await page.keyboard.press("Tab")
      await expect(edit).toBeFocused()
      await page.keyboard.press("Shift+Tab")
      await expect(search).toBeFocused()
      await page.keyboard.press("Tab")
      await page.keyboard.press("Enter")
    },
    async () => {
      await page.keyboard.press("ArrowUp")
      await expect(edit).toBeFocused()
      await page.keyboard.press("ArrowUp")
      await expect(chosen).toHaveText("No environment")
      await page.keyboard.press("ArrowDown")
      await page.keyboard.press("ArrowDown")
      await expect(chosen).toContainText("local")
      await page.keyboard.press("ArrowUp")
      // A letter goes on with the search.
      await page.keyboard.type("stag")
      await expect(search).toHaveValue("stag")
      await page.keyboard.press("ArrowDown")
      await page.keyboard.press("Enter")
    },
  ]) {
    await page.keyboard.press("e")
    await expect(search).toBeFocused()
    await open()
    await back()
  }
})

test("goes back to what was saved, not to what was typed since", async ({
  app,
  page,
}) => {
  await openEditor(app)
  await value(page).fill("saved")
  // Another app holds the lock, so the save takes a while.
  const lock = join(app.dir, ".environments", ".mutation.lock")
  await mkdir(lock)
  await page.keyboard.press("Meta+s")
  await page.keyboard.type(" and more")
  await rm(lock, { recursive: true })
  await expect
    .poll(() => app.read(".environments/local.env"))
    .toContain("base_url=saved\n")
  await expect(page.getByText("Saved local")).toBeVisible()
  await expect(app.unsaved("local")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(app.unsaved("local")).toBeHidden()
})

test("sets a missing variable where a request uses it", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  await app.fillUrl("$base_url/$team")
  await page.keyboard.press("Alt+Enter")
  const dialog = app.dialog("Set team")
  await expect(dialog.getByLabel("Value")).toBeFocused()
  await page.keyboard.type("core")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("status")).toContainText(["Saved team in local"])
  await expect(dialog).toBeHidden()
  await expect(app.url()).toBeFocused()
  expect(await app.read(".environments/local.env")).toContain("team=core")
  await page.keyboard.press("Meta+Enter")
  await expect(app.response().getByLabel("Response body")).toContainText(
    "/core",
  )

  // With the mouse, as a secret, and in another environment.
  await app.fillUrl("$base_url/$pin")
  await app.row("Ping").focus()
  await app.url().locator("[data-missing]").click()
  await app.dialog("Set pin").getByLabel("Value").fill("1234")
  await app
    .dialog("Set pin")
    .getByRole("button", { name: "Type: Plain" })
    .click()
  await app.choose("Save in", "staging", app.dialog("Set pin"))
  await app.dialog("Set pin").getByRole("button", { name: "Save" }).click()
  await expect(page.getByRole("status")).toContainText(["Saved pin in staging"])
  const file = await app.read(".environments/staging.env")
  expect(file).toContain("# @secret pin")
  expect(file).not.toContain("1234")
})
