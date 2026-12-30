import { existsSync } from "node:fs"
import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import { expect, test, type App } from "./app"

/** The window as it is before there is a collection. */
async function start({ page }: App) {
  await writeFile(
    join(process.env.NOODLE_E2E_HOME!, ".config/noodle/config.yml"),
    "collections: []\n",
  )
  await page.goto("/")
  await expect(
    page.getByRole("heading", { name: "No collections yet" }),
  ).toBeVisible()
}
const root = (app: App) => join(app.dir, "..")
/** A row of the start page, whose name has its explanation too. */
const row = ({ page }: App, name: string) =>
  page.getByRole("main").getByRole("button", { name: new RegExp(`^${name}`) })
/** The name of the open collection is on a button in the title bar. */
const collection = ({ page }: App, name: string) =>
  page.getByRole("button", { name: `Collection: ${name}` })
/** A browser asks for the path of a folder with a prompt. */
const answer = ({ page }: App, path: string) =>
  page.once("dialog", (dialog) => void dialog.accept(path))

test("creates the first collection with the keyboard", async ({ app }) => {
  await start(app)
  const { page } = app
  await expect(row(app, "New collection")).toBeFocused()
  await expect(page.getByRole("button", { name: "Sidebar" })).toHaveCount(0)
  await expect(page.getByRole("complementary")).toBeHidden()
  await page.keyboard.press("ArrowDown")
  await expect(row(app, "Open a folder")).toBeFocused()
  // Beside the rows, a click takes the focus away, but not the keys.
  await page.getByRole("main").click({ position: { x: 5, y: 5 } })
  await page.keyboard.press("ArrowDown")
  await expect(row(app, "New collection")).toBeFocused()
  await page.keyboard.press("Enter")

  const dialog = app.dialog("New collection")
  await expect(dialog.getByLabel("Name")).toBeFocused()
  await page.keyboard.type("payments")
  await dialog.getByLabel("Folder", { exact: true }).click()
  await page.keyboard.press("Meta+a")
  await page.keyboard.insertText(root(app))
  await expect(dialog).toContainText(`Creates ${root(app)}/payments`)
  await page.keyboard.press("Meta+s")
  await expect(collection(app, "payments")).toBeVisible()
  await expect(page.getByRole("complementary")).toBeVisible()
  await expect(app.row("Example")).toBeVisible()
  expect(await app.config()).toContain("payments")
})

test("opens a folder, and makes a collection of one that is none", async ({
  app,
}) => {
  await app.write("../api/cards/list.yml", "name: Cards\nmethod: GET\nurl: a\n")
  await app.write(
    "../api/state/health.yml",
    "name: Health\nmethod: GET\nurl: b\n",
  )
  await start(app)
  const { page } = app
  answer(app, join(root(app), "api"))
  await row(app, "Open a folder").click()
  const dialog = app.dialog("Make this folder a collection?")
  await expect(dialog).toContainText("It has 2 requests in 2 folders.")
  await expect(dialog.getByText("Cards", { exact: true })).toBeVisible()
  await dialog.getByRole("button", { name: "Cancel" }).click()
  expect(existsSync(join(root(app), "api/settings.yml"))).toBe(false)

  answer(app, join(root(app), "api"))
  await row(app, "Open a folder").click()
  await dialog.getByRole("button", { name: "Make collection" }).click()
  await expect(app.row("cards")).toBeVisible()
  await expect(collection(app, "api")).toBeVisible()

  // A collection opens at once, here from the list.
  await page.keyboard.press("Meta+o")
  answer(app, app.dir)
  await page.getByRole("button", { name: "Open a folder" }).click()
  await expect(app.row("Ping")).toBeVisible()
  answer(app, join(root(app), "nothing"))
  await page.keyboard.press("Meta+o")
  await page.getByRole("button", { name: "Open a folder" }).click()
  await expect(page.getByRole("alert")).toContainText("is not a folder")
})

test("creates a collection with the name from the list", async ({ app }) => {
  const { page } = app
  await page.keyboard.press("Meta+o")
  const list = app.dialog("Switch collection")
  await page.keyboard.type("bl")
  await expect(list.getByRole("option")).toHaveText([/blog/, /Create “bl”/])
  // The arrows and Tab also reach the buttons.
  await page.keyboard.press("Tab")
  await expect(list.getByRole("button", { name: "New" })).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("Tab")
  await expect(list.getByRole("button", { name: "Import" })).toBeFocused()
  await page.keyboard.press("Tab")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  const dialog = app.dialog("New collection")
  await expect(dialog.getByLabel("Name")).toHaveValue("bl")
  // Beside the open one.
  await dialog.getByRole("button", { name: "Create" }).click()
  await expect(collection(app, "bl")).toBeVisible()
  expect(existsSync(join(root(app), "bl/example.yml"))).toBe(true)
  // The same name again is an error in the dialog.
  await page.keyboard.press("Meta+o")
  await page.keyboard.type("bl")
  await list.getByText("Create “bl”").click()
  await dialog.getByRole("button", { name: "Create" }).click()
  await expect(dialog.getByRole("alert")).toBeVisible()
})

test("opens a dropped folder on the start page", async ({ app, page }) => {
  // Only the Tauri window tells what is dragged, so this takes its place.
  let tell = (_: { over: boolean; path?: string }) => {}
  await page.routeWebSocket(/token=/, (socket) => {
    socket.connectToServer()
    tell = (drag) => {
      const data = JSON.stringify({ event: "drag", ...drag })
      socket.send(
        JSON.stringify({ type: "custom", event: "noodle:message", data }),
      )
    }
  })
  await start(app)
  tell({ over: true })
  await expect(page.getByRole("main")).toContainText(
    "Drop it to open the folder",
  )
  tell({ over: false })
  await expect(row(app, "New collection")).toBeVisible()
  tell({ over: true })
  tell({ over: false, path: app.dir })
  await expect(app.row("Ping")).toBeVisible()
})
