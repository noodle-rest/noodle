import { access, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import type { Page } from "@playwright/test"
import { expect, FILES, test, type App } from "./app"

/** Sends the open request to one of the files of the server. */
async function receive(app: App, path: string) {
  await app.open("Ping")
  await app.fillUrl(`$base_url${path}`)
  await app.button("Send").click()
  await expect(app.response().getByRole("status")).toContainText("200 OK")
}
const picture = (app: App) => app.response().locator("img")
/** Whether the engine could read the picture. */
const isDrawn = (app: App) =>
  picture(app).evaluate((img: HTMLImageElement) => img.naturalWidth > 0)
/** What was copied. The engine lets a page only paste it, not read it. */
async function pasted(app: App, page: Page) {
  await app.fillUrl("")
  await page.keyboard.press("Meta+v")
  await expect(app.url()).not.toHaveText("")
  return app.url().innerText()
}
/** Answers the next question for a path. */
const answer = (page: Page, path: string) =>
  page.once("dialog", (dialog) => dialog.accept(path))

test("shows, saves, and copies a picture", async ({ app, page }) => {
  await receive(app, "/picture")
  await expect.poll(() => isDrawn(app)).toBe(true)
  await expect(app.response()).toContainText("Ping.png")
  await expect(app.button("Open")).toHaveCount(0)

  const path = join(app.dir, "saved.png")
  answer(page, path)
  await app.button("Save").click()
  await expect(page.getByText(`Saved ${path}`)).toBeVisible()
  expect(await readFile(path)).toEqual(FILES["/picture"]!.body as Buffer)
  await expect(app.button("Open")).toBeVisible()

  // The prompt of a browser does not ask before it replaces a file.
  await writeFile(path, "mine")
  answer(page, path)
  await page.keyboard.press("Meta+Alt+s")
  await expect(page.getByRole("alert")).toContainText("already exists")
  expect(await readFile(path, "utf8")).toBe("mine")

  await app.button("Copy as base64").click()
  await expect(app.button("Copied")).toBeVisible()
  expect(await pasted(app, page)).toBe(
    (FILES["/picture"]!.body as Buffer).toString("base64"),
  )
  // Not while typing in the address.
  await page.mouse.move(5, 5)
  await app.button("Save").focus()
  await page.keyboard.press("Control+Alt+d")
  await expect(app.button("Copied")).toHaveAttribute("title", "Copied")
  await expect(app.button("Copy as base64")).toBeVisible()
  expect(await pasted(app, page)).toContain("Filename: Ping.png")

  // The next response has not been saved.
  await app.fillUrl("$base_url/picture")
  await app.button("Send").click()
  await expect.poll(() => isDrawn(app)).toBe(true)
  await expect(app.button("Open")).toHaveCount(0)
})

test("shows a drawing that is not UTF-8", async ({ app }) => {
  await receive(app, "/utf16-drawing")
  await expect.poll(() => isDrawn(app)).toBe(true)
})

test("still opens a saved file after another one was saved", async ({
  app,
  page,
}) => {
  const save = async (name: string) => {
    answer(page, join(app.dir, name))
    await app.button("Save").click()
    await expect(app.button("Open")).toBeVisible()
  }
  await receive(app, "/picture")
  await save("first.png")
  await app.row("users").click()
  await app.open("List users")
  await app.button("Send").click()
  await expect(app.response().getByRole("status")).toContainText("200 OK")
  await expect(app.button("Open")).toHaveCount(0)
  await save("second.json")
  await app.open("Ping")
  await expect(app.button("Open")).toBeVisible()
})

test("saves nothing when the question is cancelled", async ({ app, page }) => {
  await receive(app, "/archive")
  await expect(app.response()).toContainText("no preview for this type")
  page.once("dialog", (dialog) => dialog.dismiss())
  await app.button("Save").click()
  await expect(app.button("Open")).toHaveCount(0)
  await expect(access(join(app.dir, "Ping.zip"))).rejects.toThrow()
})

test("says when a picture cannot be shown", async ({ app }) => {
  await receive(app, "/broken-picture")
  await expect(app.response()).toContainText("This image cannot be shown.")
  await expect(app.button("Save")).toBeVisible()
})

test("shows a large picture only when asked", async ({ app, page }) => {
  await receive(app, "/large-picture")
  await expect(app.button("Save")).toBeVisible()
  await expect(picture(app)).toHaveCount(0)
  // More than what can be copied.
  await expect(app.button("Copy as base64")).toHaveCount(0)
  await app.button("Show response preview").click()
  await expect.poll(() => isDrawn(app)).toBe(true)
  await page.keyboard.press("m")
  await expect(picture(app)).toHaveCount(0)
})

test("switches an SVG between its picture and its raw text, and saves it", async ({
  app,
  page,
}) => {
  await receive(app, "/drawing")
  await expect.poll(() => isDrawn(app)).toBe(true)
  await app.button("Show raw response").click()
  const source = app.response().getByLabel("Response body")
  await expect(source).toContainText("<circle")
  await page.keyboard.press("m")
  await expect(source).toHaveCount(0)
  await expect(picture(app)).toBeVisible()

  const path = join(app.dir, "saved.svg")
  answer(page, path)
  await app.button("Save").click()
  await expect(page.getByText(`Saved ${path}`)).toBeVisible()
  expect(await readFile(path, "utf8")).toBe(FILES["/drawing"]!.body as string)
  await app.button("Copy body").click()
  await expect(app.button("Copied")).toBeVisible()
  expect(await pasted(app, page)).toContain("<circle")
})

test("keeps the shortcuts while a PDF has the focus", async ({ app, page }) => {
  await receive(app, "/document")
  const frame = app.response().locator("iframe")
  await expect(frame).toBeVisible()
  await frame.click()
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.tagName))
    .toBe("IFRAME")
  // The pane of the document is the active one.
  const active = page.locator(".app")
  await expect(active).toHaveAttribute("data-active", "response")
  // The buttons are over the document.
  await app.button("Copy details").click()
  await expect(app.button("Copied")).toBeVisible()
  await frame.click()

  await page.keyboard.press("Meta+p")
  await expect(page.getByRole("dialog")).toContainText("Save response file")
  await page.keyboard.press("Escape")
  await frame.click()
  await page.keyboard.press("Tab")
  await expect(active).toHaveAttribute("data-active", "sidebar")
  // With the keyboard, back into the document.
  await page.keyboard.press("Shift+Tab")
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.tagName))
    .toBe("IFRAME")
  await page.keyboard.press("ArrowRight")
  await expect(
    app.response().getByRole("button", { name: /^Headers/ }),
  ).toHaveAttribute("aria-pressed", "true")
})

test("opens no website from a link in a PDF", async ({ app, page }) => {
  await receive(app, "/linked-document")
  const frame = app.response().locator("iframe")
  await expect(frame).toBeVisible()
  const refused = page.waitForEvent("console", (message) =>
    message.text().includes("https://noodle.invalid/"),
  )
  await frame.click()
  expect((await refused).text()).toContain("Content Security Policy")
  expect(page.frames().map((shown) => shown.url())).toEqual([
    page.url(),
    expect.stringMatching(/^blob:/),
  ])
})

test("types in a form of a PDF", async ({ app, page }) => {
  await receive(app, "/form")
  const frame = app.response().locator("iframe")
  await expect(frame).toBeVisible()
  // The engine makes the field on a click.
  await frame.click()
  const field = frame.contentFrame().locator("input, textarea")
  await expect(field).toBeFocused()
  // Both letters are shortcuts elsewhere.
  await page.keyboard.type("gm")
  await expect(field).toHaveValue("gm")
  await page.keyboard.press("Escape")
  await page.keyboard.press("ArrowRight")
  await expect(
    app.response().getByRole("button", { name: /^Headers/ }),
  ).toHaveAttribute("aria-pressed", "true")
})

test("keeps every button in view in a narrow pane", async ({ app, page }) => {
  await page.setViewportSize({ width: 760, height: 480 })
  await receive(app, "/drawing")
  page.once("dialog", (dialog) => dialog.accept(`${app.dir}/drawing.svg`))
  await app.button("Save").click()
  await app.button("Dismiss").click()
  await page.keyboard.press("Meta+l")
  for (const name of ["Show raw response", "Copy body", "Open", "Save"])
    await expect(app.button(name)).toBeInViewport({ ratio: 1 })
  await app.button("Show raw response").click()
  await expect(app.button("Show response preview")).toBeVisible()
})

test("switches JSON and XML between formatted and raw", async ({
  app,
  page,
}) => {
  const lines = app.response().locator(".cm-line")
  await receive(app, "/compact.json")
  await expect(lines).toHaveCount(6)
  await app.button("Show raw response").click()
  await expect(lines).toHaveText(['{"a":1.0,"b":[2]}'])
  // The choice stays for the next response.
  await receive(app, "/compact.xml")
  await expect(lines).toHaveText(["<a><b>1</b><c/></a>"])
  await app
    .response()
    .getByRole("button", { name: "Body", exact: true })
    .click()
  await page.keyboard.press("Meta+Alt+f")
  await expect(lines).toHaveText(["<a>", "  <b>1</b>", "  <c/>", "</a>"])
  // Copies what the server sent.
  await app.button("Copy body").click()
  await expect(app.button("Copied")).toBeVisible()
  expect(await pasted(app, page)).toContain("<a><b>1</b><c/></a>")
  // Saves it too, also from the formatted view.
  const path = join(app.dir, "saved.xml")
  await receive(app, "/compact.xml")
  answer(page, path)
  await app.button("Save").click()
  await expect(app.button("Open")).toBeVisible()
  expect(await readFile(path, "utf8")).toBe("<a><b>1</b><c/></a>")
})

test("folds the first line of a large body", async ({ app }) => {
  await receive(app, "/large.json")
  const gutter = app.response().locator(".cm-foldGutter .cm-gutterElement")
  const lines = app.response().locator(".cm-line")
  // The first element only keeps the width of the column.
  await gutter.nth(1).getByTitle("Fold line").click()
  await expect(lines).toHaveText(["{…}"])
})
