import { existsSync } from "node:fs"
import { rm } from "node:fs/promises"
import { join } from "node:path"
import { expect, test, type App } from "./app"

const REFUND = "name: Refund\nmethod: PSOT\nurl: $base_url/refund\n"
const file = ({ page }: App) => page.getByRole("region", { name: "File" })
const editor = (app: App) => file(app).getByLabel("YAML")
async function reopen({ page }: App) {
  await page.goto("/")
}
/** Replaces the whole text of the editor. */
async function type(app: App, text: string) {
  await editor(app).click()
  await app.page.keyboard.press("Meta+a")
  await app.page.keyboard.insertText(text)
}

test("fixes a request in its place, and the rest works", async ({ app }) => {
  const { page } = app
  await app.write("users/refund.yml", REFUND)
  await reopen(app)
  await app.open("Ping")
  await app.url().click()
  await page.keyboard.press("Control+w")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await app.button("Send").click()
  await expect(app.response()).toContainText("/ping")

  // The closed folder tells it too.
  await expect(
    app.row("users").getByLabel("A file inside has a problem"),
  ).toBeVisible()
  await app.row("users").click()
  await app.row("refund.yml").click()
  await expect(file(app)).toContainText("users/refund.yml")
  await expect(file(app)).toContainText('Line 2: invalid method "PSOT"')

  await type(app, REFUND.replace("PSOT", "PIST"))
  await expect(file(app)).toContainText('invalid method "PIST"')
  await page.keyboard.press("Meta+s")
  await expect(page.getByRole("alert")).toContainText("Fix the YAML first")
  expect(await app.read("users/refund.yml")).toBe(REFUND)

  const fixed = `# mine\n${REFUND.replace("PSOT", "POST")}`
  await type(app, fixed)
  await expect(file(app).getByText(/invalid method/)).toHaveCount(0)
  await page.keyboard.press("Meta+s")
  // It opens as the request that it now is.
  await expect(
    page.getByRole("main", { name: "Refund", exact: true }),
  ).toBeVisible()
  await expect(app.url()).toContainText("refund")
  expect(await app.read("users/refund.yml")).toBe(fixed)
  await expect(app.row("refund.yml")).toHaveCount(0)
})

test("does not send without the headers of a folder with a problem", async ({
  app,
}) => {
  const { page } = app
  await app.write("users/folder.yml", "meta:\n  name: Team\nheadders: {}\n")
  await reopen(app)
  await app
    .row("users")
    .getByRole("img", { name: /problem/ })
    .waitFor()
  await app.row("users").locator(".arrow").click()
  await app.open("List users")
  await app.button("Send").click()
  await expect(app.response()).toContainText(
    "Not sent: users/folder.yml has a problem",
  )
  await app.response().getByRole("button", { name: "Fix the file" }).click()
  await expect(editor(app)).toBeFocused()

  // Deleting it keeps the folder and its requests.
  await page.keyboard.press("Control+w")
  const dialog = app.dialog("Delete users/folder.yml?")
  await expect(dialog).toContainText("The requests of the folder stay.")
  await page.keyboard.press("y")
  await expect(page.getByRole("region", { name: "Folder" })).toBeVisible()
  expect(existsSync(join(app.dir, "users/folder.yml"))).toBe(false)
  await app.open("List users")
  await app.button("Send").click()
  await expect(app.response()).toContainText("/users")
})

test("opens the settings of the collection when they have a problem", async ({
  app,
}) => {
  const { page } = app
  const settings = await app.read("settings.yml")
  await app.write("settings.yml", `${settings}enviroment: local\n`)
  await reopen(app)
  await expect(file(app)).toContainText(
    "Nothing can be sent until this file is fixed",
  )
  await expect(file(app).getByRole("button", { name: "Delete" })).toHaveCount(0)
  await app.open("Ping")
  await app.button("Send").click()
  await expect(app.response()).toContainText("settings.yml has a problem")
  // Its settings open as the file.
  await page.keyboard.press("F6")
  await expect(file(app)).toContainText('unknown key "enviroment"')
  await type(app, settings)
  await expect(file(app).getByText(/unknown key/)).toHaveCount(0)
  await page.keyboard.press("Meta+s")
  await expect(page.getByRole("main", { name: "Ping" })).toBeVisible()
  await app.button("Send").click()
  await expect(app.response()).toContainText("/ping")
})

test("asks before it loses or replaces changes, and blocks a run", async ({
  app,
}) => {
  const { page } = app
  await app.write("refund.yml", REFUND)
  await reopen(app)
  await app.row("refund.yml").click()
  await expect(editor(app)).toBeVisible()
  await type(app, REFUND.replace("PSOT", "PUT"))
  await app.row("Ping").click()
  await page.keyboard.press("F5")
  await expect(page.getByRole("main")).toContainText(
    "Fix the files with a problem before a run",
  )
  await app.button("Open refund.yml").click()
  await expect(editor(app)).toContainText("PUT")

  await app.write("refund.yml", REFUND.replace("PSOT", "PIST"))
  await page.keyboard.press("Meta+s")
  const dialog = app.dialog("This file changed on disk")
  await dialog.getByRole("button", { name: "Load the file" }).click()
  await expect(editor(app)).toContainText("PIST")
  // Another app fixes it.
  await app.write("refund.yml", REFUND.replace("PSOT", "POST"))
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await expect(
    page.getByRole("main", { name: "Refund", exact: true }),
  ).toBeVisible()
})

test("opens only the broken file of an old collection", async ({ app }) => {
  const { page } = app
  const settings = await app.read("settings.yml")
  await app.write("settings.yml", settings.replace(/schema_version.*\n/, ""))
  await app.write("refund.yml", REFUND)
  await reopen(app)
  // A draft from before the upgrade could later inherit other auth.
  await app.row("Ping").click()
  await expect(page.getByRole("alert")).toContainText("Fix refund.yml first")
  await expect(file(app)).toContainText("PSOT")
  await type(app, REFUND.replace("PSOT", "POST"))
  await page.keyboard.press("Meta+s")
  await expect(
    page.getByRole("main", { name: "Refund", exact: true }),
  ).toBeVisible()
  expect(await app.read("settings.yml")).toContain("schema_version: 2")
  await app.open("Ping")
  await app.button("Send").click()
  await expect(app.response()).toContainText("/ping")
})

test("keeps what is typed while a file is saved, and says that a run would miss it", async ({
  app,
}) => {
  const { page } = app
  const fixed = REFUND.replace("PSOT", "PUT")
  await app.write("refund.yml", REFUND)
  await reopen(app)
  await app.row("refund.yml").click()
  await expect(editor(app)).toBeVisible()
  await type(app, fixed)
  await expect(file(app).getByText(/invalid method/)).toHaveCount(0)
  // Another process that writes holds the save until it is done.
  const lock = ".noodle/requests.lock"
  await app.write(`${lock}/owner`, `${process.pid}:test`)
  await page.keyboard.press("Meta+s")
  await page.keyboard.press("Meta+ArrowDown")
  await page.keyboard.insertText("seq: 7\n")
  await rm(join(app.dir, lock), { recursive: true })
  await expect(page.getByText("Saved refund.yml")).toBeVisible()
  expect(await app.read("refund.yml")).toBe(fixed)
  await expect(app.row("Refund")).toBeVisible()
  await expect(editor(app)).toContainText("seq: 7")

  await app.row("Ping").click()
  await page.keyboard.press("F5")
  await expect(page.getByRole("main")).toContainText(
    "There are unsaved changes in refund.yml",
  )
  await app.button("Open refund.yml").click()
  await page.keyboard.press("Meta+s")
  await expect(
    page.getByRole("main", { name: "Refund", exact: true }),
  ).toBeVisible()
  expect(await app.read("refund.yml")).toBe(`${fixed}seq: 7\n`)
})
