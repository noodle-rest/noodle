import { mkdtemp, readFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Page } from "@playwright/test"
import { expect, test, type App } from "./app"

const folder = async () => mkdtemp(join(tmpdir(), "noodle-export-"))
/** Answers the next question for a path. */
const answer = (page: Page, path: string) =>
  page.once("dialog", (dialog) => dialog.accept(path))
const pane = (page: Page) => page.locator("[data-pane=request]")
const openTab = (page: Page, name: string) =>
  expect(pane(page).getByRole("button", { name, pressed: true })).toBeVisible()
const notice = (page: Page) => page.locator(".notice")
/** Not only the last one, because the one before can still fade out. */
const says = (page: Page, text: string | RegExp) =>
  expect(notice(page).filter({ hasText: text })).toHaveCount(1)
async function command(page: Page, name: string) {
  await page.keyboard.press("Meta+p")
  await page.keyboard.insertText(name)
  await expect(page.getByRole("option").first()).toContainText(name)
  await page.keyboard.press("Enter")
}
async function send(app: App, name: string) {
  await app.open(name)
  await app.button("Send").click()
  await expect(app.response().locator(".status")).toContainText("200")
}

test("exports the activity of a folder", async ({ app, page }) => {
  const to = await folder()
  await app.open("users")
  await page.keyboard.press("g")
  await page.keyboard.press("y")
  await expect(pane(page)).toContainText("No activity yet.")
  await expect(app.button("Export as CSV")).toHaveCount(0)

  await send(app, "List users")
  await app.open("users")
  const button = app.button("Export as CSV")
  answer(page, join(to, "mouse.csv"))
  await button.click()
  await says(page, "mouse.csv")
  const csv = await readFile(join(to, "mouse.csv"), "utf8")
  expect(csv).toContain("List users")

  await page.keyboard.press("g")
  await page.keyboard.press("y")
  await expect(page.getByRole("contentinfo")).toContainText("export CSV")
  answer(page, join(to, "key.csv"))
  await page.keyboard.press("x")
  await says(page, "key.csv")
  answer(page, join(to, "command.csv"))
  await command(page, "Export activity as CSV")
  await says(page, "command.csv")
})

test("exports an entry of the timeline", async ({ app, page }) => {
  const to = await folder()
  await send(app, "Ping")
  await app
    .response()
    .getByRole("button", { name: /^Timeline/ })
    .click()
  await page.locator(".timeline button").first().click()
  const window = page.getByRole("dialog")
  answer(page, join(to, "mouse.yml"))
  await window.getByRole("button", { name: "Export" }).click()
  const said = window.locator(".notice")
  await expect(said).toContainText("mouse.yml")
  expect(await readFile(join(to, "mouse.yml"), "utf8")).toContain(
    '"path":"/ping"',
  )
  answer(page, join(to, "key.yml"))
  await page.keyboard.press("e")
  await expect(said).toContainText("key.yml")
  await expect(window).toBeVisible()
})

test("opens a failure of a run where it is written", async ({ app, page }) => {
  await app.write(
    "users/folder.yml",
    "tests: |\n  test('has a name', () => expect(1).toBe(2))\n",
  )
  await app.write(
    "users/get.yml",
    "name: Get user\nmethod: GET\nurl: $base_url/users/1\nassert:\n  - expression: status\n    operator: equals\n    value: 201\n",
  )
  await page.reload()
  await app.open("Ping")
  await page.keyboard.press("F5")
  await page.keyboard.press("Control+Enter")
  const row = page
    .getByRole("region", { name: "Runner" })
    .getByRole("button", { name: /Get user/ })
  const details = page.locator(".run-details")
  const footer = page.getByRole("contentinfo")
  await row.click()
  await expect(details.locator("li.failed")).toHaveCount(2)
  await expect(footer).toContainText("open failure")

  await details.locator("li.failed").filter({ hasText: "status" }).click()
  await expect(page.getByRole("main", { name: "Get user" })).toBeVisible()
  await openTab(page, "Assert 1")

  // Two places, so the key asks which one.
  await page.keyboard.press("F5")
  await expect(details.locator("li.failed")).toHaveCount(2)
  await page.keyboard.press("o")
  await expect(page.getByRole("option")).toHaveCount(2)
  await page.keyboard.insertText("name")
  await page.keyboard.press("Enter")
  await openTab(page, "Tests")
  await expect(pane(page)).toContainText("has a name")
})

test("reloads without losing changes, and shows the last notice again", async ({
  app,
  page,
}) => {
  await page.keyboard.press("Meta+p")
  await page.keyboard.insertText("last notice")
  await expect(page.getByRole("option")).toHaveCount(0)
  await page.keyboard.press("Escape")

  await command(page, "Reload collection")
  await says(page, /^Reloaded shop$/)
  await app.open("Ping")
  await app.fillUrl("$base_url/changed")
  await app.write(
    "users/new.yml",
    "name: From outside\nmethod: GET\nurl: $base_url/new\n",
  )
  await command(page, "Reload collection")
  await says(page, "Your unsaved changes are still here.")
  await expect(app.url()).toContainText("/changed")
  await expect(app.unsaved("Ping")).toBeVisible()

  await command(page, "Show the last notice")
  await says(page, "Just now: Reloaded shop")
  // While a text has the focus, Escape is for the text.
  await app.row("Ping").focus()
  await page.keyboard.press("Escape")
  await expect(notice(page)).toHaveCount(0)
})

test("installs the skill for agents", async ({ app, page }) => {
  await app.open("Ping")
  await command(page, "Install the Noodle skill for agents")
  await says(page, /Noodle skill (installed|updated)/)
})

test("installs noodle for the terminal only from an installed app", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  await command(page, "Install noodle in the terminal")
  await says(page, "Only the installed desktop app can install noodle")
})
