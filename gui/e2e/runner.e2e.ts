import { expect, test, type App } from "./app"

const list = (app: App) =>
  app.page.getByRole("region", { name: "Requests of the run" })
const details = (app: App) => app.page.getByRole("region", { name: "Result" })
const count = (app: App) => app.page.getByRole("main").locator(".url .count")
const box = (app: App, name: string) =>
  list(app).getByRole("checkbox", { name, exact: true })
const result = (app: App, name: string) =>
  list(app).getByRole("button", { name: new RegExp(name) })

test("runs the collection and opens a result with the keyboard", async ({
  app,
  page,
}) => {
  await app.write(
    "broken.yml",
    "name: Broken\nmethod: GET\nurl: $base_url/broken\nassert:\n  - expression: status\n    operator: equals\n    value: 201\n",
  )
  await page.reload()
  await expect(app.row("Broken")).toBeVisible()
  await page.keyboard.press("F5")
  await expect(count(app)).toHaveText("3 requests")
  // The folder is the first row.
  await page.keyboard.press("Space")
  await expect(box(app, "users")).not.toBeChecked()
  await expect(box(app, "List users")).not.toBeChecked()
  await expect(count(app)).toHaveText("2 requests")
  await page.keyboard.press("Space")
  await page.keyboard.press("Control+Enter")
  await expect(count(app)).toHaveText(/^1 failed, 2 passed in /)
  await expect(list(app).getByRole("table")).toContainText("1 failed, 2 passed")

  // The arrows only move until a result is open.
  await page.keyboard.press("ArrowDown")
  await expect(result(app, "List users")).toBeFocused()
  await expect(details(app)).toBeHidden()
  await page.keyboard.press("Enter")
  await expect(details(app)).toBeVisible()
  await page.keyboard.press("ArrowDown")
  await expect(result(app, "Broken")).toHaveAttribute("aria-current", "true")
  // What failed shows first.
  await expect(details(app)).toContainText("got 200")
  await page.keyboard.press("o")
  await expect(page.getByRole("main", { name: "Broken" })).toBeVisible()

  // The result is still there, and Escape goes back to the selection.
  await page.keyboard.press("F5")
  await expect(details(app)).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(box(app, "Broken")).toBeChecked()
  await expect(count(app)).toHaveText("3 requests")
})

test("chooses with tags and a data file, and shows one group per row", async ({
  app,
  page,
}) => {
  await app.write(
    "tagged.yml",
    "name: Tagged\nmethod: GET\nurl: $base_url/$user\ntags: [smoke]\n",
  )
  await app.write("users.csv", "user\nann\nbob\n")
  await page.reload()
  await expect(app.row("Tagged")).toBeVisible()
  await page.getByRole("button", { name: "Runner" }).click()
  await app.button("Tags: All tags").click()
  await page.keyboard.type("nightly")
  await expect(list(app)).toContainText("No request has the tag nightly.")
  await expect(app.button("Run")).toBeDisabled()
  await page.keyboard.press("Meta+a")
  await page.keyboard.type("smoke")
  await page.keyboard.press("Enter")
  await page.keyboard.press("Escape")
  await expect(count(app)).toHaveText("1 request")
  await expect(box(app, "Ping")).toBeDisabled()

  await app.button("Data file: No data file").click()
  await page.keyboard.insertText("./missing.csv")
  await expect(app.dialog("Data file")).toContainText(
    "This file does not exist",
  )
  await expect(app.button("Run")).toBeDisabled()
  await page.keyboard.press("Meta+a")
  await page.keyboard.insertText("./users.csv")
  await expect(app.dialog("Data file")).toContainText("2 rows.")
  await page.keyboard.press("Escape")
  await expect(count(app)).toHaveText("1 request, 2 times")
  await app.button("Run").click()
  await expect(list(app)).toContainText("Row 2 of 2")
  await result(app, "Tagged").last().click()
  await expect(details(app)).toContainText("/bob")
  await app.button("Change the selection").click()
  await expect(count(app)).toHaveText("1 request, 2 times")
})

test("goes on with a folder while something else is open, and stops", async ({
  app,
  page,
}) => {
  await app.write(
    "users/slow.yml",
    "name: Slow\nmethod: GET\nurl: $base_url/slow\n",
  )
  await page.reload()
  await app.row("users").click({ button: "right" })
  await page.getByRole("menuitem", { name: "Run folder" }).click()
  await expect(box(app, "users")).toBeChecked()
  await expect(box(app, "Ping")).not.toBeChecked()
  await app.button("Run").click()
  await expect(count(app)).toHaveText("1 of 2")

  await app.open("Ping")
  await expect(app.button("Send")).toBeDisabled()
  const runner = page.getByRole("button", { name: "Runner" })
  await expect(runner).toContainText("1 of 2")
  await runner.click()
  await app.button("Stop").click()
  await expect(count(app)).toHaveText("Stopped, 1 passed")
  await expect(result(app, "Slow")).toContainText("Stopped")
})

test("asks for saved changes, and says why a run did not start", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  await app.fillUrl("$base_url/other")
  await page.keyboard.press("F5")
  await expect(list(app)).toContainText("Ping has unsaved changes.")
  await expect(app.button("Run")).toBeDisabled()
  await app.button("Open Ping").click()
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("Ping")).toBeHidden()

  await app.write(
    "users/list.yml",
    "name: List users\nmethod: GET\nurl: $base_url/users\nscripts:\n  pre: const = 3\n",
  )
  await page.keyboard.press("F5")
  await app.button("Run").click()
  await expect(list(app)).toContainText("The run did not start")
  await app.button("Open List users").click()
  await expect(page.getByRole("main", { name: "List users" })).toBeVisible()
})
