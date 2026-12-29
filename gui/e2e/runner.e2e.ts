import { expect, test, type App } from "./app"

const list = (app: App) => app.page.getByRole("region", { name: "Runner" })
const details = (app: App) => app.page.getByRole("region", { name: "Result" })
const filter = (app: App) => app.page.getByLabel("Filter requests")
const status = (app: App) => list(app).getByRole("status")
const box = (app: App, name: string) =>
  list(app).getByRole("checkbox", { name, exact: true })
const result = (app: App, name: string) =>
  list(app).locator(".ran").getByRole("button", { name })
const tab = (app: App, name: string) =>
  list(app)
    .locator(".tabs")
    .getByRole("button", { name: new RegExp(`^${name}`) })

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
  await expect(status(app)).toHaveText("3 selected")
  // The first row has all of them, and its key works from everywhere in the list.
  await page.keyboard.press("Space")
  await expect(status(app)).toHaveText("0 selected")
  await expect(app.button("Run")).toBeDisabled()
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Space")
  await expect(box(app, "List users")).toBeChecked()
  await expect(status(app)).toHaveText("1 selected")
  await page.keyboard.press("Meta+a")
  await expect(box(app, "Select all")).toBeChecked()
  await page.keyboard.press("Control+Enter")
  await expect(tab(app, "Results")).toHaveText("Results1")
  await expect(status(app)).toHaveText(/ m?s$/)

  // The arrows only move until a result is open.
  await page.keyboard.press("ArrowDown")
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

  // The result is still there, and Escape closes only that.
  await page.keyboard.press("F5")
  await expect(details(app)).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(details(app)).toBeHidden()
  await expect(result(app, "Broken")).toBeFocused()
  await list(app).getByText("Failed 1").click()
  await expect(result(app, "Ping")).toBeHidden()
  await expect(result(app, "Broken")).toBeVisible()
})

test("filters by name, folder, and the tags that exist", async ({
  app,
  page,
}) => {
  await app.write(
    "tagged.yml",
    "name: Tagged\nmethod: GET\nurl: $base_url/tagged\ntags: [smoke, slow one]\n",
  )
  await app.write("users/folder.yml", "meta:\n  name: People\ntags: [smoke]\n")
  await page.reload()
  await expect(app.row("Tagged")).toBeVisible()
  await page.getByRole("button", { name: "Runner" }).click()
  await page.keyboard.press("/")
  await page.keyboard.type("people")
  await expect(status(app)).toHaveText("1 selected")
  await expect(box(app, "Select all 1 match")).toBeChecked()
  await expect(box(app, "Ping")).toBeHidden()
  // The arrow goes to the list, and Escape in the text clears it.
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Space")
  await expect(app.button("Run")).toBeDisabled()
  await page.keyboard.press("/")
  await page.keyboard.press("Escape")
  await expect(status(app)).toHaveText("2 selected")
  await expect(box(app, "List users")).not.toBeChecked()

  // The list of the tags, while typing and in the menu.
  await page.keyboard.type("#")
  const completions = page.locator(".cm-tooltip-autocomplete li")
  await expect(completions).toHaveText(["#slow one1", "#smoke2"])
  await page.keyboard.type("slow")
  await expect(completions).toHaveCount(1)
  await page.keyboard.press("Enter")
  // It is one tag, which Backspace removes as a whole.
  const chosen = filter(app).locator(".tag")
  await expect(chosen).toHaveText("slow one")
  await expect(box(app, "Tagged")).toBeVisible()
  await expect(box(app, "List users")).toBeHidden()
  await page.keyboard.press("Backspace")
  await expect(chosen).toBeVisible()
  await page.keyboard.press("Backspace")
  await expect(chosen).toBeHidden()
  // Its sign is gone too.
  await expect(filter(app)).toHaveText("Filter by name, folder, or tag")
  await expect(box(app, "List users")).toBeVisible()
  await page.keyboard.type("ping")
  await app.button("Clear the filter").click()
  await app.button("Tags").click()
  await page.getByRole("option", { name: "smoke" }).click()
  await expect(chosen).toHaveText("smoke")
  await expect(box(app, "List users")).toBeVisible()
  await expect(box(app, "Ping")).toBeHidden()
  await app.button("Run").click()
  await expect(result(app, "Tagged")).toBeVisible()
  await expect(result(app, "List users")).toBeHidden()
})

test("runs once for each row of a data file", async ({ app, page }) => {
  await app.write(
    "greet.yml",
    "name: Greet\nmethod: GET\nurl: $base_url/$user\n",
  )
  await app.write("users.csv", "user\nann\nbob\n")
  await page.reload()
  await expect(app.row("Greet")).toBeVisible()
  await page.keyboard.press("F5")
  await page.keyboard.press("/")
  await page.keyboard.type("greet")
  await tab(app, "Options").click()
  const file = list(app).getByRole("textbox", { name: "Data file" })
  await file.click()
  await page.keyboard.insertText("./missing.csv")
  await expect(list(app)).toContainText("This file does not exist")
  await expect(app.button("Run")).toBeDisabled()
  await page.keyboard.press("Meta+a")
  await page.keyboard.insertText("./users.csv")
  await expect(list(app)).toContainText("2 rows.")
  await tab(app, "Requests").click()
  await expect(status(app)).toHaveText("1 selected, 2 times")
  await app.button("Run").click()
  await expect(list(app)).toContainText("Row 2 of 2")
  await result(app, "Greet").last().click()
  await expect(details(app)).toContainText("/bob")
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
  await expect(filter(app)).toHaveText("users/")
  await expect(box(app, "Ping")).toBeHidden()
  await app.button("Run").click()
  await expect(status(app)).toHaveText("1 of 2")

  await app.open("Ping")
  await expect(app.button("Send")).toBeDisabled()
  const runner = page.getByRole("button", { name: "Runner" })
  await expect(runner).toContainText("1 of 2")
  await runner.click()
  await app.button("Stop").click()
  await expect(status(app)).toHaveText(/^Stopped after /)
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
