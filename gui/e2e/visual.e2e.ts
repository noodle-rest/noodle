import type { Page } from "@playwright/test"
import { expect, test, type App } from "./app"

/** Sends the open request to one of the files of the server. */
async function receive(app: App, path: string) {
  await app.open("Ping")
  await app.url().fill(`$base_url${path}`)
  await app.button("Send").click()
  const status = app.response().getByRole("status")
  await expect(status).toContainText("200 OK")
  // Its status shows before all of it arrived.
  await expect(status).not.toContainText("Receiving")
}
const rows = (app: App) => app.response().getByRole("treeitem")
const row = (app: App, name: string) =>
  rows(app).filter({ has: app.page.getByText(name, { exact: true }) })
const focusBody = (app: App) =>
  app.response().getByRole("button", { name: "Body", exact: true }).click()
/** The clipboard, which the engine lets a page only paste. */
async function pasted(app: App, page: Page) {
  await app.url().fill("")
  await page.keyboard.press("Meta+v")
  await expect(app.url()).not.toHaveText("")
  return app.url().innerText()
}

test("shows JSON as rows, with the mouse and the keyboard", async ({
  app,
  page,
}) => {
  await receive(app, "/users.json")
  await focusBody(app)
  await page.keyboard.press("m")
  await expect(rows(app)).toHaveCount(4)
  await expect(row(app, "users")).toContainText("[3 items]")
  // A very long value waits until it is opened.
  await expect(row(app, "file")).toContainText("<base64 · 68.4 KB · image/png>")

  // The keys work at once in the new view.
  for (const key of ["ArrowDown", "ArrowDown", "ArrowDown", "Enter"])
    await page.keyboard.press(key)
  await expect(rows(app)).toHaveCount(7)
  await expect(row(app, "[1]")).toContainText('id 2name "Bob"active false')
  await row(app, "[1]").getByText("[1]").click()
  await expect(rows(app)).toHaveCount(11)
  await row(app, "bio").getByText("bio").click()
  await expect(app.response().getByLabel("bio", { exact: true })).toContainText(
    "Bob writes.",
  )

  // What is open stays after a look at the source.
  await app.button("Show response source").click()
  await expect(app.response().getByLabel("Response body")).toBeVisible()
  await app.button("Show visual response").click()
  await expect(rows(app)).toHaveCount(11)
  await expect(app.response().getByLabel("bio", { exact: true })).toBeVisible()
})

test("filters the visual view by names and values", async ({ app, page }) => {
  await receive(app, "/users.json")
  await focusBody(app)
  await page.keyboard.press("m")
  await expect(rows(app)).toHaveCount(4)
  await page.keyboard.press("/")
  await page.keyboard.type('"bob"')
  await expect(app.response()).toContainText("1 match")
  await expect(row(app, "users")).toContainText("[1 of 3 items]")
  await expect(row(app, "[0]")).toHaveCount(0)
  await expect(app.response().locator("mark")).toHaveText('"Bob"')
  // What is closed while it filters stays closed after a look at the source.
  const users = row(app, "users")
  await users.getByText("users", { exact: true }).click()
  await expect(users).toHaveAttribute("aria-expanded", "false")
  await app.button("Show response source").click()
  await app.button("Show visual response").click()
  await expect(users).toHaveAttribute("aria-expanded", "false")
  await app.response().getByLabel("Filter names and values").click()
  await page.keyboard.press("End")
  await page.keyboard.type("gone")
  await expect(app.response()).toContainText("No name or value contains")
  await page.keyboard.press("Escape")
  await expect(rows(app)).toHaveCount(4)
  // Raw or formatted is for the source: its button stays, and its key does nothing.
  const raw = app.button("Show raw response")
  await expect(raw).toBeDisabled()
  await page.keyboard.press("Meta+Alt+f")
  await page.keyboard.press("m")
  await expect(raw).toBeEnabled()
})

test("filters JSON with JSONPath, and copies the result", async ({
  app,
  page,
}) => {
  await receive(app, "/users.json")
  await focusBody(app)
  await page.keyboard.press("/")
  await page.keyboard.type("$.users[?(@.active)].name")
  await expect(app.response()).toContainText("2 matches")
  const body = app.response().getByLabel("Response body")
  await expect(body.locator(".cm-line")).toHaveText([
    "[",
    '  "Ada",',
    '  "Cy"',
    "]",
  ])
  // The raw text is that of the whole body.
  await expect(app.button("Show raw response")).toBeDisabled()
  await app.button("Copy the result").click()
  await expect(app.button("Copied")).toBeVisible()

  await app
    .response()
    .getByRole("textbox", { name: "Filter with JSONPath" })
    .fill("$.users[?(")
  await expect(app.response()).toContainText("Invalid JSONPath")
  await expect(body).toContainText('"total": 3')
  await page.keyboard.press("Escape")
  await expect(app.button("Filter with JSONPath")).toBeVisible()
  await expect(app.button("Show raw response")).toBeEnabled()
  // Ctrl+F finds requests, also from a body. The palette searches its text.
  await page.keyboard.press("Meta+f")
  await expect(page.getByPlaceholder("Find request")).toBeFocused()
  await page.keyboard.press("Escape")
  const search = app.response().locator(".cm-panel")
  await expect(search).toHaveCount(0)
  await expect(app.button("Search body")).toHaveCount(0)
  await page.keyboard.press("Meta+p")
  await page.getByText("Search response text").click()
  await expect(search.locator("input").first()).toBeFocused()
  expect(await pasted(app, page)).toContain('"Ada"')
})

test("shows XML as rows, and says why invalid JSON has none", async ({
  app,
  page,
}) => {
  await receive(app, "/compact.xml")
  await app.button("Show visual response").click()
  await row(app, "a").getByText("a", { exact: true }).click()
  await expect(row(app, "b")).toContainText("1")
  // The choice stays for the next response.
  await receive(app, "/broken.json")
  await expect(app.response()).toContainText("Cannot visualize this body")
  await focusBody(app)
  await page.keyboard.press("m")
  await expect(app.response().getByLabel("Response body")).toContainText(
    '{"a":',
  )
})

test("opens the visual view of a large body, and moves to its end", async ({
  app,
  page,
}) => {
  await receive(app, "/large.json")
  await focusBody(app)
  await page.keyboard.press("m")
  await row(app, "items").getByText("items", { exact: true }).click()
  await expect(row(app, "[0]")).toBeVisible()
  await page.keyboard.press("End")
  await expect(row(app, "[119999]")).toBeInViewport()
  // Only what is in view is on the page.
  expect(await rows(app).count()).toBeLessThan(80)
})

test("opens the filters on a keyboard where / is Shift+7", async ({
  app,
  page,
}) => {
  const slash = () =>
    page.evaluate(() =>
      document.activeElement!.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "/",
          code: "Digit7",
          shiftKey: true,
          bubbles: true,
          cancelable: true,
        }),
      ),
    )
  await receive(app, "/users.json")
  await focusBody(app)
  await slash()
  await expect(
    app.response().getByRole("textbox", { name: "Filter with JSONPath" }),
  ).toBeFocused()
  await page.keyboard.press("Escape")
  await page.keyboard.press("m")
  await expect(row(app, "users")).toBeVisible()
  await slash()
  await expect(
    app.response().getByRole("textbox", { name: "Filter names and values" }),
  ).toBeFocused()
})

test("lines up the values, and copies the path of the selected row", async ({
  app,
  page,
}) => {
  await receive(app, "/users.json")
  await focusBody(app)
  await page.keyboard.press("m")
  await row(app, "users").getByText("users", { exact: true }).click()
  await row(app, "[1]").getByText("[1]", { exact: true }).click()
  const left = async (value: string) =>
    (await rows(app).locator("code", { hasText: value }).last().boundingBox())!
      .x
  const name = await left('"Bob"')
  expect(await left("false")).toBeCloseTo(name, 0)
  await rows(app).getByText("false", { exact: true }).last().click()
  const path = app
    .response()
    .getByRole("button", { name: /^(Copy the path|Copied)/ })
  await expect(path).toHaveText("$.users[1].active")
  await path.click()
  await expect(app.button("Copied")).toBeVisible()
  // The arrows go on from the row, and the keyboard copies from the palette.
  await page.keyboard.press("ArrowUp")
  await expect(path).toHaveText("$.users[1].name")
  await page.keyboard.press("Meta+p")
  await page.keyboard.type("path of the selected")
  await page.keyboard.press("Enter")
  await expect(app.button("Copied")).toBeVisible()
  await page.keyboard.press("m")
  await page.keyboard.press("/")
  await page.keyboard.press("Meta+v")
  await expect(app.response().getByLabel("Response body")).toHaveText(
    /^\[\s*"Bob"\]$/,
  )
})

test("moves in the rows of a saved body, not to another entry", async ({
  app,
  page,
}) => {
  await receive(app, "/users.json")
  await receive(app, "/users.json")
  await app.response().getByRole("button", { name: "Timeline" }).click()
  await page.keyboard.press("Enter")
  const window = page.getByRole("dialog")
  await expect(window.getByLabel("Saved response body")).toBeVisible()
  await page.keyboard.press("m")
  await expect(window.getByRole("tree")).toBeFocused()
  await page.keyboard.press("ArrowDown")
  await expect(window.locator('[aria-selected="true"]')).toHaveCount(1)
  await expect(window.getByRole("button", { name: "Newer" })).toBeDisabled()
})

test("filters NDJSON whose first line is a number", async ({ app, page }) => {
  await receive(app, "/lines")
  await focusBody(app)
  await page.keyboard.press("m")
  await page.keyboard.press("/")
  await page.keyboard.type("$[1].id")
  await expect(app.response().getByLabel("Response body")).toHaveText(
    /^\[\s*2\]$/,
  )
})
