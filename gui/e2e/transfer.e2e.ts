import { readFile, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import type { Page } from "@playwright/test"
import { expect, FILES, test, type App } from "./app"

const command = async (page: Page, name: string) => {
  await page.keyboard.press("Meta+p")
  await page.keyboard.type(name)
  await page.keyboard.press("Enter")
}
const paste = (page: Page, text: string) =>
  page.evaluate((text) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData("text", text)
    const paste = { clipboardData, bubbles: true, cancelable: true }
    document.activeElement!.dispatchEvent(new ClipboardEvent("paste", paste))
  }, text)
const link = (app: App) =>
  app.dialog("Import collection").getByLabel("Link or path")

test("imports a chosen file as a new collection, and opens it", async ({
  app,
  page,
}) => {
  const file = join(dirname(app.dir), "pets.json")
  await writeFile(file, FILES["/openapi.json"]!.body)
  await page.keyboard.press("Meta+o")
  await page.getByRole("button", { name: "Import", exact: true }).click()
  const dialog = app.dialog("Import collection")
  await expect(link(app)).not.toBeFocused()
  page.once("dialog", (prompt) => prompt.accept(file))
  await dialog.getByRole("button", { name: "Choose a file" }).click()

  const tree = dialog.getByLabel("What is imported")
  await expect(tree).toContainText("List pets")
  await expect(tree).toContainText("Callbacks describe incoming calls")
  await expect(tree.locator(".skipped")).toHaveText("TRACE /pets")
  await expect(dialog).toContainText("OpenAPI: 2 requests, 1 folder")
  await expect(dialog).toContainText("Creates pets")
  await page.keyboard.press("Meta+s")
  await expect(dialog).toBeHidden()
  await expect(app.row("pets")).toBeVisible()
  await expect(app.row("Ping")).toBeHidden()
  expect(await app.config()).toContain(join(dirname(app.dir), "pets"))
})

test("imports a pasted link into the open collection", async ({
  app,
  page,
}) => {
  await command(page, "import coll")
  // No field has the focus.
  await expect(link(app)).not.toBeFocused()
  await paste(page, `${app.api}/openapi.json`)
  const dialog = app.dialog("Import collection")
  await expect(dialog).toContainText("List pets")
  await dialog.getByText("This collection").click()
  await expect(dialog).not.toContainText("Creates")
  await dialog.getByRole("button", { name: "Import" }).click()
  await expect(dialog).toBeHidden()
  await expect(page.getByRole("status")).toContainText(["Imported 2 requests"])
  await expect(app.row("pets")).toBeVisible()
  await expect(app.row("Ping")).toBeVisible()
})

test("cancels a download, and says why a link does not work", async ({
  app,
  page,
}) => {
  await command(page, "import coll")
  const dialog = app.dialog("Import collection")
  await link(app).fill(`${app.api}/slow`)
  await page.keyboard.press("Enter")
  await expect(dialog).toContainText("Downloading")
  await dialog.getByRole("button", { name: "Cancel" }).click()
  await expect(dialog).toContainText("Drop a file here")
  await expect(link(app)).toHaveValue(`${app.api}/slow`)
  await expect(link(app)).toBeFocused()

  await link(app).fill(`${app.api}/ping`)
  await dialog.getByRole("button", { name: "Open", exact: true }).click()
  await expect(dialog.getByRole("alert")).toContainText(
    "This link could not be imported",
  )
  await expect(link(app)).toHaveValue(`${app.api}/ping`)
  await page.keyboard.press("Escape")
  await expect(dialog).toBeHidden()
})

test("reads another source before it imports", async ({ app, page }) => {
  await command(page, "import coll")
  const dialog = app.dialog("Import collection")
  await expect(dialog).toBeVisible()
  await paste(page, `${app.api}/openapi.json`)
  await expect(dialog).toContainText("List pets")
  await dialog.getByRole("textbox", { name: "Source" }).click()
  await page.keyboard.press("Meta+a")
  await page.keyboard.insertText(`${app.api}/ping`)
  await page.keyboard.press("Meta+s")
  await expect(dialog.getByRole("alert")).toContainText("could not be imported")
  await link(app).fill(`${app.api}/openapi.json`)
  await page.keyboard.press("Enter")
  await expect(dialog).toContainText("List pets")

  // Each path has a button for the mouse, which Tab reaches too.
  await dialog.getByRole("textbox", { name: "Source" }).click()
  await page.keyboard.press("Tab")
  await expect(
    dialog.getByRole("button", { name: "Choose a file" }),
  ).toBeFocused()

  const folder = dialog.getByRole("textbox", { name: "Folder" })
  await folder.click()
  await page.keyboard.press("Meta+a")
  await page.keyboard.insertText(app.dir)
  await page.keyboard.press("Meta+s")
  await expect(dialog.getByRole("alert")).toContainText("outside")
  await expect(dialog).toContainText("List pets")
  await expect(dialog.getByRole("button", { name: "Import" })).toBeEnabled()
})

test("creates a request from a cURL command", async ({ app, page }) => {
  await page.keyboard.press("Meta+n")
  const dialog = app.dialog("New request")
  await page.keyboard.type("Add a pet")
  // The arrows switch back and forth, and the focus stays on the switch.
  await page.keyboard.press("Shift+Tab")
  const from = (name: string) =>
    dialog.getByRole("radio", { name, exact: true })
  await expect(from("URL")).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect(from("cURL")).toBeFocused()
  await page.keyboard.press("ArrowLeft")
  await expect(from("URL")).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("Tab")
  await expect(dialog.getByLabel("Name")).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(dialog.getByRole("textbox", { name: "cURL" })).toBeFocused()
  // Every control is a stop, and the last one leads to the first.
  await page.keyboard.press("Tab")
  await expect(dialog.getByLabel("Folder")).toBeFocused()
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")
  await expect(dialog.getByRole("button", { name: "Create" })).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(from("cURL")).toBeFocused()
  // Also after a click.
  await dialog.getByText("URL", { exact: true }).first().click()
  await page.keyboard.press("ArrowRight")
  await expect(from("cURL")).toBeFocused()
  await dialog.getByRole("textbox", { name: "cURL" }).click()
  await page.keyboard.insertText("wget x")
  await page.keyboard.press("Meta+s")
  await expect(dialog.getByRole("alert")).toBeVisible()
  await page.keyboard.press("Meta+a")
  await page.keyboard.insertText(
    `curl ${app.api}/pets \\\n  -H 'Accept: text/plain' \\\n  -d '{"a":1}'`,
  )
  await page.keyboard.press("Meta+s")
  await expect(page.getByRole("main", { name: "Add a pet" })).toBeVisible()
  await expect(app.url()).toHaveText(`${app.api}/pets`)
  expect(await app.read("add-a-pet.yml")).toContain("method: POST")
})

test("goes through a new request with Tab", async ({ app, page }) => {
  await page.keyboard.press("Meta+n")
  const dialog = app.dialog("New request")
  const stops = [
    dialog.getByLabel("Name"),
    dialog.getByLabel("Method"),
    dialog.getByRole("textbox", { name: "URL" }),
    dialog.getByLabel("Folder"),
    dialog.getByRole("button", { name: "Cancel" }),
    dialog.getByRole("button", { name: "Create" }),
    dialog.getByRole("radio", { name: "URL", exact: true }),
  ]
  for (const stop of stops) {
    await expect(stop).toBeFocused()
    await page.keyboard.press("Tab")
  }
  await expect(stops[0]!).toBeFocused()
  // Back, and on from the open list of methods.
  for (const stop of stops.toReversed()) {
    await page.keyboard.press("Shift+Tab")
    await expect(stop).toBeFocused()
  }
  await page.keyboard.press("Tab")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("option", { name: "POST" })).toBeVisible()
  await page.keyboard.press("Tab")
  await expect(stops[2]!).toBeFocused()
})

test("exports the collection from its settings", async ({ app, page }) => {
  const folder = join(dirname(app.dir), "exports")
  await page.getByRole("button", { name: "Collection settings" }).click()
  await page.getByText("Export collection").click()
  const dialog = app.dialog(/^Export/)
  await expect(dialog).toContainText("Creates shop.openapi.yml")
  await dialog.getByText("Postman").click()
  await expect(dialog).toContainText("Creates shop-postman")
  await dialog.getByRole("textbox", { name: "Folder" }).click()
  await page.keyboard.press("Meta+a")
  await page.keyboard.insertText(folder)
  await page.keyboard.press("Meta+s")
  await expect(page.getByRole("status")).toContainText(["Exported to"])
  const file = "shop-postman/collection.postman_collection.json"
  expect(await readFile(join(folder, file), "utf8")).toContain("List users")
})

test("asks to save before an export", async ({ app, page }) => {
  await app.open("Ping")
  await app.fillUrl("$base_url/pong")
  await command(page, "export coll")
  await page.keyboard.press("Meta+s")
  await expect(app.dialog(/^Export/).getByRole("alert")).toContainText(
    "Save all changes",
  )
})

test("starts a new collection with its only environment", async ({
  app,
  page,
}) => {
  const file = join(dirname(app.dir), "birds.json")
  const { info, ...birds } = JSON.parse(String(FILES["/openapi.json"]!.body))
  const servers = [{ url: app.api }]
  await writeFile(
    file,
    JSON.stringify({ ...birds, info: { ...info, title: "Birds" }, servers }),
  )
  await command(page, "import coll")
  const dialog = app.dialog("Import collection")
  page.once("dialog", (prompt) => prompt.accept(file))
  await dialog.getByRole("button", { name: "Choose a file" }).click()
  await expect(dialog).toContainText("List pets")
  await page.keyboard.press("Meta+s")
  await expect(page.getByRole("status")).toContainText([
    "The environment default is active.",
  ])
  await expect(
    page.getByRole("button", { name: "Environment: default" }),
  ).toBeVisible()
  await app.row("pets").click()
  await app.open("List pets")
  await app.button("Send").click()
  await expect(app.response()).toContainText("200 OK")
})
