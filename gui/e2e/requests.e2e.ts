import { stat, unlink } from "node:fs/promises"
import { join } from "node:path"
import { expect, test } from "./app"

test("edits and saves a request with the mouse", async ({ app, page }) => {
  await app.open("Ping")
  await expect(app.url()).toHaveText("$base_url/ping")
  await app.url().fill("$base_url/pong?page=2")
  await app.choose("Method", "POST", page.getByRole("main"))
  await expect(app.unsaved("Ping")).toBeVisible()
  await page.getByRole("banner").getByRole("button", { name: "Save" }).click()
  await expect(page.getByRole("status")).toContainText(["Saved Ping"])
  await expect(app.unsaved("Ping")).toBeHidden()

  const file = await app.read("ping.yml")
  expect(file).toContain("method: POST")
  expect(file).toContain("url: $base_url/pong\n")
  expect(file).toContain("page")
  // The window does not show assertions, so they must survive.
  expect(file).toContain("expression: status")
})

test("finds, edits, and saves a request with the keyboard", async ({
  app,
  page,
}) => {
  await page.keyboard.press("Meta+f")
  await page.keyboard.type("list")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("main", { name: "List users" })).toBeVisible()
  // Its folder opens too.
  await expect(app.row("List users")).toHaveAttribute("aria-current", "true")
  await page.keyboard.press("g")
  await page.keyboard.press("u")
  await expect(app.url()).toBeFocused()
  await page.keyboard.press("End")
  await page.keyboard.type("/all")
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("List users")).toBeHidden()
  await expect
    .poll(() => app.read("users/list.yml"))
    .toContain("url: $base_url/users/all")
})

test("adds a header and turns it off", async ({ app, page }) => {
  await app.open("Ping")
  const row = app.request().locator(".kv")
  await row.last().getByLabel("Name").fill("X-Team")
  await row.first().getByLabel("Value").fill("api")
  await row.first().getByRole("checkbox").uncheck()
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("Ping")).toBeHidden()
  const file = await app.read("ping.yml")
  expect(file).toContain("X-Team")
  expect(file).toContain("enabled: false")
})

test("keeps unsaved changes when another request opens", async ({ app }) => {
  await app.open("Ping")
  await app.url().fill("$base_url/draft")
  await app.row("users").click()
  await app.open("List users")
  await expect(app.unsaved("Ping")).toBeVisible()
  await app.open("Ping")
  await expect(app.url()).toHaveText("$base_url/draft")
  expect(await app.read("ping.yml")).toContain("$base_url/ping")
})

test.describe("when the file changed on disk", () => {
  const theirs = "name: Ping\nmethod: GET\nurl: $base_url/theirs\n"

  test.beforeEach(async ({ app, page }) => {
    await app.open("Ping")
    await app.url().fill("$base_url/mine")
    await app.write("ping.yml", theirs)
    await page.keyboard.press("Meta+s")
    await expect(app.dialog("This request changed on disk")).toBeVisible()
    expect(await app.read("ping.yml")).toBe(theirs)
  })

  test("keeps my version", async ({ app, page }) => {
    await page.keyboard.press("y")
    await expect(app.dialog("This request changed on disk")).toBeHidden()
    await expect(app.unsaved("Ping")).toBeHidden()
    expect(await app.read("ping.yml")).toContain("$base_url/mine")
  })

  test("loads the file", async ({ app, page }) => {
    await page.getByRole("button", { name: "Load the file" }).click()
    await expect(app.url()).toHaveText("$base_url/theirs")
    await expect(app.unsaved("Ping")).toBeHidden()
    expect(await app.read("ping.yml")).toBe(theirs)
  })

  test("changes nothing on Cancel", async ({ app, page }) => {
    await page.keyboard.press("n")
    await expect(app.dialog("This request changed on disk")).toBeHidden()
    await expect(app.url()).toHaveText("$base_url/mine")
    await expect(app.unsaved("Ping")).toBeVisible()
    expect(await app.read("ping.yml")).toBe(theirs)
  })
})

test("shows changes of other apps when it gets the focus", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  await app.write("ping.yml", "name: Pong\nmethod: GET\nurl: $base_url/pong\n")
  await app.write("new.yml", "name: Added\nmethod: GET\nurl: $base_url/new\n")
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await expect(app.row("Added")).toBeVisible()
  await expect(app.row("Pong")).toBeVisible()
  await expect(app.url()).toHaveText("$base_url/pong")
})

test("creates a folder and a request in it", async ({ app, page }) => {
  await page.keyboard.press("Meta+Alt+n")
  await page.keyboard.type("orders")
  await page.keyboard.press("Enter")
  await expect(app.row("orders")).toBeVisible()

  await page.getByRole("button", { name: "⌘N new", exact: true }).click()
  const form = app.dialog("New request")
  await form.getByLabel("Name").fill("Get order")
  await form.getByLabel("URL", { exact: true }).fill("$base_url/orders/:id")
  await app.choose("Folder", "orders", form)
  await form.getByRole("button", { name: "Create" }).click()
  await expect(form).toBeHidden()
  await expect(page.getByRole("main", { name: "Get order" })).toBeVisible()
  expect(await app.read("orders/get-order.yml")).toContain(
    "url: $base_url/orders/:id",
  )
})

test("keeps the form open when a request has that name", async ({
  app,
  page,
}) => {
  const before = await app.read("ping.yml")
  await page.keyboard.press("Meta+n")
  const form = app.dialog("New request")
  await form.getByLabel("Name").fill("Ping")
  await page.keyboard.press("Meta+s")
  await expect(form.getByRole("alert")).toBeVisible()
  expect(await app.read("ping.yml")).toBe(before)
})

test("renames a request and keeps its other changes unsaved", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  await app.request().locator(".kv").last().getByLabel("Name").fill("X-Draft")
  await page.keyboard.press("Meta+e")
  const form = app.dialog("Edit request")
  await form.getByLabel("Name").fill("Health")
  await form.getByRole("button", { name: "Save" }).click()
  await expect(form).toBeHidden()
  await expect(app.row("Ping")).toBeHidden()
  await expect(app.unsaved("Health")).toBeVisible()
  const file = await app.read("health.yml")
  expect(file).toContain("name: Health")
  expect(file).not.toContain("X-Draft")
  await expect(stat(join(app.dir, "ping.yml"))).rejects.toThrow()
})

test("duplicates a request from its menu", async ({ app, page }) => {
  await app.row("Ping").click({ button: "right" })
  await page.getByRole("menuitem", { name: "Duplicate" }).click()
  await app
    .dialog("Duplicate request")
    .getByRole("button", { name: "Duplicate" })
    .click()
  await expect(page.getByRole("main", { name: "Ping copy" })).toBeVisible()
  await expect(app.row("Ping")).toBeVisible()
  expect(await app.read("ping-copy.yml")).toContain("$base_url/ping")
})

test("deletes a request only after a yes", async ({ app, page }) => {
  await app.open("Ping")
  await page.keyboard.press("Control+w")
  await page.keyboard.press("n")
  await expect(app.dialog("Delete Ping?")).toBeHidden()
  await expect(app.row("Ping")).toBeVisible()
  await app.read("ping.yml")

  await page.keyboard.press("Control+w")
  await page.keyboard.press("y")
  await expect(app.row("Ping")).toBeHidden()
  await expect(page.getByText("Select a request, or create one.")).toBeVisible()
  await expect(stat(join(app.dir, "ping.yml"))).rejects.toThrow()
})

test("discards the changes of one request, or of all", async ({
  app,
  page,
}) => {
  await app.row("users").click()
  await app.open("List users")
  await app.url().fill("$base_url/a")
  await app.open("Ping")
  await app.url().fill("$base_url/b")

  await app.row("Ping").click({ button: "right" })
  await page.getByRole("menuitem", { name: "Discard changes" }).click()
  await page.getByRole("button", { name: "Discard" }).click()
  await expect(app.url()).toHaveText("$base_url/ping")
  await expect(app.unsaved("List users")).toBeVisible()

  await app.url().fill("$base_url/c")
  await app.row("Ping").focus()
  await page.keyboard.press("Meta+z")
  await expect(app.dialog(/Discard all/).getByRole("listitem")).toHaveText([
    "List users",
    "Ping",
  ])
  await page.keyboard.press("y")
  await expect(app.unsaved("Ping")).toBeHidden()
  await expect(app.unsaved("List users")).toBeHidden()
})

test("asks before another collection discards the changes", async ({
  app,
  page,
}) => {
  const switchTo = async (name: string) => {
    await page.keyboard.press("Meta+o")
    await page.getByRole("option", { name }).click()
  }
  await app.open("Ping")
  await app.url().fill("$base_url/draft")
  await switchTo("blog")
  await page.getByRole("button", { name: "Cancel" }).click()
  await expect(app.url()).toHaveText("$base_url/draft")

  await switchTo("blog")
  await page.getByRole("button", { name: "Discard" }).click()
  await expect(app.row("Posts")).toBeVisible()
  await expect(app.row("Ping")).toBeHidden()
  await switchTo("shop")
  await app.open("Ping")
  await expect(app.url()).toHaveText("$base_url/ping")
})

test("says when the file of a request is gone", async ({ app, page }) => {
  await unlink(join(app.dir, "ping.yml"))
  await app.row("Ping").click()
  await expect(page.getByRole("main").getByRole("alert")).toBeVisible()
})
