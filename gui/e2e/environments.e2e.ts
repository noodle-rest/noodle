import { stat } from "node:fs/promises"
import { join } from "node:path"
import type { Page } from "@playwright/test"
import { expect, test, type App } from "./app"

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
