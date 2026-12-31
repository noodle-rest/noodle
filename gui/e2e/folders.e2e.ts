import { chmod, readFile, rm, stat } from "node:fs/promises"
import { join } from "node:path"
import { expect, test, type App } from "./app"

const pane = (app: App) => app.page.getByRole("region", { name: "Folder" })
const tab = (app: App, name: string) =>
  // Its name goes on with its number, or "Not empty".
  pane(app).getByRole("button", { name: new RegExp(`^${name}`) })

test("opens a folder with its name and expands it with its arrow", async ({
  app,
}) => {
  const users = app.row("users")
  await app.open("users")
  await expect(users).toHaveAttribute("aria-current", "true")
  await expect(app.row("List users")).toBeVisible()
  // Only a click on the open folder collapses it.
  await users.click()
  await expect(app.row("List users")).toBeHidden()
  await users.click()
  await expect(app.row("List users")).toBeVisible()
  await app.open("Ping")
  await app.open("users")
  await expect(app.row("List users")).toBeVisible()

  await app.open("Ping")
  await users.locator(".arrow").click()
  await expect(app.row("List users")).toBeHidden()
  await expect(app.url()).toHaveText("$base_url/ping")
})

test("moves through folders with the keyboard", async ({ app, page }) => {
  await app.open("Ping")
  await page.keyboard.press("ArrowUp")
  await expect(pane(app)).toBeVisible()
  // The arrows show the folder, but expand it only when asked.
  await expect(app.row("List users")).toBeHidden()
  await expect(app.row("users")).not.toHaveCSS(
    "background-color",
    "rgba(0, 0, 0, 0)",
  )
  await page.keyboard.press("ArrowRight")
  await expect(app.row("List users")).toBeVisible()
  await page.keyboard.press("Enter")
  await expect(app.row("List users")).toBeHidden()

  await page.keyboard.press("Tab")
  await page.keyboard.press("Enter")
  await page.keyboard.type(" and teams")
  await page.keyboard.press("Enter")
  await expect(app.unsaved("users")).toBeVisible()
  await page.keyboard.press("Meta+s")
  await expect(app.row("users and teams")).toBeVisible()
  await expect(app.unsaved("users and teams")).toBeHidden()
  expect(await app.read("users/folder.yml")).toContain("name: users and teams")

  await page.keyboard.press("Escape")
  await page.keyboard.press("g")
  await page.keyboard.press("a")
  await expect(tab(app, "Auth")).toHaveAttribute("aria-pressed", "true")
})

test("tags a folder and opens it in the external editor", async ({
  app,
  page,
}) => {
  const setting = (label: string) =>
    pane(app).locator(".setting", { hasText: label })
  await app.open("users")
  await pane(app).getByLabel("Name").fill("User accounts")
  await pane(app).getByLabel("Tags").fill("smoke")
  await page.keyboard.press("Enter")
  await pane(app).getByLabel("Tags").fill("slow")
  await expect(app.unsaved("users")).toBeVisible()
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("User accounts")).toBeHidden()
  // Its row has the new name only after it is saved, so this waits for the file.
  await expect
    .poll(() => app.read("users/folder.yml").catch(() => ""))
    .toContain("tags:\n  - smoke\n  - slow\n")

  await pane(app).getByRole("button", { name: "Remove smoke" }).click()
  await expect(app.unsaved("User accounts")).toBeVisible()
  await setting("Tags").focus()
  await page.keyboard.press("Meta+d")
  await expect(app.unsaved("User accounts")).toBeHidden()
  await expect(setting("Tags")).toContainText("smoke")

  // The directory keeps its name. The keyboard opens it like a click.
  await expect(setting("Location").locator("span")).toHaveText("users")
  await page.keyboard.press("ArrowDown")
  await expect(setting("Location")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect
    .poll(() =>
      readFile(join(process.env.NOODLE_E2E_HOME!, "opened.txt"), "utf8").catch(
        () => "",
      ),
    )
    .toMatch(new RegExp(` ${join(app.dir, "users")}$`))
})

test("sends the headers and auth of a folder with its requests", async ({
  app,
  page,
}) => {
  await app.open("users")
  await tab(app, "Headers").click()
  const row = pane(app).locator(".kv").last()
  await row.getByLabel("Name").fill("X-Team")
  await pane(app).locator(".kv").first().getByLabel("Value").fill("blue")
  await tab(app, "Auth").click()
  await app.choose("Auth type", "Bearer Token", pane(app))
  await pane(app).getByLabel("Token", { exact: false }).last().fill("abc")
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("users")).toBeHidden()
  const file = await app.read("users/folder.yml")
  expect(file).toContain("X-Team: blue")
  expect(file).toContain("token: abc")

  await app.open("List users")
  await app.button("Send").click()
  await app
    .response()
    .getByRole("button", { name: /^Headers/ })
    .click()
  await expect(app.response()).toContainText("X-Team")
  await expect(app.response()).toContainText("Authorization[REDACTED]")

  // The folder opens again on its last tab, also after a restart.
  await page.reload()
  await app.open("users")
  await expect(tab(app, "Auth")).toHaveAttribute("aria-pressed", "true")
})

test("adds a script to a folder and restores it", async ({ app, page }) => {
  await app.write("users/folder.yml", "scripts:\n  pre: const a = 1\n")
  await app.open("users")
  await expect(tab(app, "Pre Script")).toBeVisible()
  await expect(tab(app, "Tests")).toBeHidden()
  await pane(app).getByRole("button", { name: "More" }).click()
  await page.getByRole("menuitem", { name: "Tests" }).click()
  await pane(app).locator(".cm-content").fill("nothing()")
  await expect(pane(app).getByRole("status")).toContainText("nothing")
  await page.keyboard.press("Escape")
  await page.keyboard.press("Meta+d")
  await expect(app.unsaved("users")).toBeHidden()
  // It stays in view without its script.
  await tab(app, "General").click()
  await expect(tab(app, "Tests")).toBeVisible()
})

test("creates in a folder from its menu", async ({ app, page }) => {
  await app.row("users").click({ button: "right" })
  const menu = page.getByRole("menu", { name: "Folder actions" })
  await menu.getByRole("menuitem", { name: "New folder here" }).click()
  await app.dialog("New folder").getByLabel("Name").fill("Admins")
  await page.keyboard.press("Enter")
  await expect(app.row("Admins")).toBeVisible()

  await app.row("Admins").click({ button: "right" })
  await menu.getByRole("menuitem", { name: "New request here" }).click()
  const form = app.dialog("New request")
  await form.getByLabel("Name").fill("Get admin")
  await form.getByRole("textbox", { name: "URL" }).fill("$base_url/admin")
  await form.getByRole("button", { name: "Create" }).click()
  await expect(page.getByRole("main", { name: "Get admin" })).toBeVisible()
  expect(await app.read("users/admins/get-admin.yml")).toContain("/admin")
})

test("deletes a folder with the unsaved requests inside", async ({
  app,
  page,
}) => {
  await app.write("users/old/folder.yml", "meta:\n  name: old\n")
  await page.reload()
  await app.open("users")
  // Another app deletes a folder with a draft, which shows no more.
  await app.open("old")
  await pane(app).getByLabel("Name").fill("Draft")
  await rm(join(app.dir, "users/old"), { recursive: true })
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await expect(app.row("old")).toBeHidden()
  await app.open("List users")
  await app.fillUrl("$base_url/draft")
  await app.row("users").click({ button: "right" })
  await page.getByRole("menuitem", { name: "Delete" }).click()
  const question = app.dialog("Delete users?")
  await expect(question).toContainText("everything inside, also 1 request.")
  await page.keyboard.press("n")
  await expect(question).toBeHidden()
  await expect(app.row("users")).toBeVisible()

  await page.keyboard.press("Control+w")
  await question.getByRole("button", { name: "Delete" }).click()
  await expect(app.row("users")).toBeHidden()
  await expect(page.getByText("Select a request, or create one.")).toBeVisible()
  await expect(stat(join(app.dir, "users"))).rejects.toThrow()
  // Nothing is left to discard.
  await page.keyboard.press("Meta+z")
  await expect(page.getByRole("dialog")).toBeHidden()
})

test("asks when folder.yml changed on disk, and discards", async ({
  app,
  page,
}) => {
  const name = pane(app).getByLabel("Name")
  await app.open("users")
  await name.fill("Mine")
  await app.write("users/folder.yml", "meta:\n  name: Theirs\n")
  await page.keyboard.press("Meta+s")
  await expect(app.dialog("This folder changed on disk")).toBeVisible()
  await page.getByRole("button", { name: "Load the file" }).click()
  await expect(name).toHaveValue("Theirs")

  await name.fill("Mine")
  await page.keyboard.press("Meta+s")
  await expect(app.row("Mine")).toBeVisible()

  // Its own version replaces the file, once that works.
  const file = join(app.dir, "users/folder.yml")
  await name.fill("Ours")
  await app.write("users/folder.yml", "meta:\n  name: Theirs\n")
  await chmod(file, 0o444)
  await page.keyboard.press("Meta+s")
  const question = app.dialog("This folder changed on disk")
  await question.getByRole("button", { name: "Keep my version" }).click()
  await expect(question.getByRole("alert")).toBeVisible()
  await chmod(file, 0o644)
  await question.getByRole("button", { name: "Keep my version" }).click()
  await expect(question).toBeHidden()
  await expect(app.row("Ours")).toBeVisible()

  await name.fill("Draft")
  await app.open("Ping")
  await app.fillUrl("$base_url/draft")
  await app.row("Ping").focus()
  await page.keyboard.press("Meta+z")
  await expect(app.dialog(/Discard all/).getByRole("listitem")).toHaveText([
    "Ping",
    "Ours (folder)",
  ])
  await page.keyboard.press("y")
  await app.open("Ours")
  await expect(name).toHaveValue("Ours")
})

test("shows the activity of a folder, and opens what failed", async ({
  app,
  page,
}) => {
  await app.write(
    "users/get.yml",
    "name: Get user\nmethod: GET\nurl: $base_url/users/1\nassert:\n  - expression: status\n    operator: equals\n    value: 201\n",
  )
  await page.reload()
  await app.open("users")
  await page.keyboard.press("g")
  await page.keyboard.press("y")
  await expect(pane(app)).toContainText("No activity yet.")

  const badge = app.response().locator(".status")
  await app.open("List users")
  await app.button("Send").click()
  await expect(badge).toContainText("200")
  await app.open("Get user")
  await app.button("Send").click()
  await expect(badge).toContainText("200")
  await app.open("users")
  await expect(pane(app)).toContainText("2 of 2 requests")
  await expect(pane(app)).toContainText("50% of 2 results")
  const rows = (section: string) =>
    pane(app).getByRole("region", { name: section }).getByRole("button")
  await expect(rows("Timing")).toHaveCount(2)
  await expect(rows("Timing").locator(".bar")).toHaveCount(2)
  await expect(rows("Never sent")).toHaveCount(0)
  const failure = rows("Recent failures")
  await expect(failure).toHaveCount(1)
  await expect(failure).toContainText("Get user")
  await expect(failure).toContainText("Assertion failed")

  // The keyboard reaches each row, and the first row follows the last one.
  await page.keyboard.press("Tab")
  await expect(pane(app).locator(".entries button:focus")).toHaveCount(1)
  await page.keyboard.press("End")
  await page.keyboard.press("ArrowDown")
  await expect(pane(app).locator(".entries button").first()).toBeFocused()
  await failure.focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("main", { name: "Get user" })).toBeVisible()
  await expect(page.getByRole("dialog")).toContainText("200")
  await page.keyboard.press("Escape")
  await expect(app.response().locator(".timeline button")).toBeFocused()

  await app.open("users")
  await rows("Timing").filter({ hasText: "List users" }).click()
  await expect(page.getByRole("main", { name: "List users" })).toBeVisible()
  await expect(page.getByRole("dialog")).toBeHidden()

  // The other environment has no results of its own.
  await app.open("users")
  await page.keyboard.press("e")
  await page.getByRole("option", { name: "staging" }).click()
  await expect(pane(app)).toContainText("No saved sends in staging.")
})

test("reopens on the last folder and its tab", async ({ app, page }) => {
  await app.write(
    "users/admins/list.yml",
    "name: List admins\nmethod: GET\nurl: $base_url/admins\n",
  )
  await page.reload()
  await app.open("users")
  await app.open("admins")
  await pane(app).getByRole("button", { name: /^Auth/ }).click()
  // Its parent is closed, so it opens again.
  await app.row("users").locator(".arrow").click()
  await expect(app.row("admins")).toBeHidden()
  await expect
    .poll(() => app.read(".noodle/ui-state.yml"))
    .toMatch(/lastRequest: users\/admins\/[^]*users\/admins: auth/)

  await page.reload()
  await expect(page.getByRole("main", { name: "admins" })).toBeVisible()
  await expect(app.row("admins")).toBeVisible()
  await expect(
    pane(app).getByRole("combobox", { name: "Auth type" }),
  ).toBeVisible()

  await app.open("List admins")
  await page.reload()
  await expect(page.getByRole("main", { name: "List admins" })).toBeVisible()
})

test("shows where an inherited auth comes from and opens it", async ({
  app,
  page,
}) => {
  const request = page.getByRole("region", { name: "Request" })
  await app.open("users")
  await app.open("List users")
  await request.getByRole("button", { name: /^Auth/ }).click()
  await expect(request).toContainText(
    "No auth in its folders or the collection",
  )

  await app.open("users")
  await tab(app, "Auth").click()
  await app.choose("Auth type", "Bearer Token", pane(app))
  await pane(app).getByLabel("Token", { exact: false }).last().fill("abc")
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("users")).toBeHidden()
  await tab(app, "General").click()

  // It opens the auth, not the last tab.
  await app.open("List users")
  await expect(request).toContainText(
    "Uses Bearer Token, from the folder users",
  )
  await request.getByRole("button", { name: /^Auth/ }).click()
  await expect(request.locator(".toolbar")).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(
    request.getByRole("button", { name: "Open folder auth" }),
  ).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(tab(app, "Auth")).toHaveAttribute("aria-pressed", "true")

  // Also in the place of its YAML, and when it was not read before.
  await page.keyboard.press("Meta+Alt+e")
  await expect(pane(app).getByLabel("YAML").first()).toBeVisible()
  await app.open("List users")
  await request.getByRole("button", { name: "Open folder auth" }).click()
  await expect(tab(app, "Auth")).toHaveAttribute("aria-pressed", "true")
  await app.open("List users")
  await page.reload()
  await request.getByRole("button", { name: "Open folder auth" }).click()
  await expect(pane(app).locator(".setting").first()).toBeFocused()

  await app.choose("Auth type", "Inherit", pane(app))
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("users")).toBeHidden()
  await page.keyboard.press("F6")
  const collection = page.getByRole("region", { name: "Collection" })
  await collection.getByRole("button", { name: /^Auth/ }).click()
  await app.choose("Auth type", "Bearer Token", collection)
  await collection.getByRole("button", { name: "General" }).click()
  await app.open("List users")
  await request.getByRole("button", { name: "Open collection auth" }).click()
  await expect(
    collection.getByRole("button", { name: /^Auth/ }),
  ).toHaveAttribute("aria-pressed", "true")
})
