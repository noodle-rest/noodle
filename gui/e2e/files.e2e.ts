import { access, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import type { Page } from "@playwright/test"
import { expect, FILES, test, type App } from "./app"

/** Sends the open request to one of the files of the server. */
async function receive(app: App, path: string) {
  await app.open("Ping")
  await app.url().fill(`$base_url${path}`)
  await app.button("Send").click()
  await expect(app.response().getByRole("status")).toContainText("200 OK")
}
const picture = (app: App) => app.response().locator("img")
/** Whether the engine could read the picture. */
const isDrawn = (app: App) =>
  picture(app).evaluate((img: HTMLImageElement) => img.naturalWidth > 0)
/** What was copied. The engine lets a page only paste it, not read it. */
async function pasted(app: App, page: Page) {
  await app.url().fill("")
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
  await app.button("Copied").focus()
  await page.keyboard.press("Control+Alt+d")
  await expect(app.button("Copied")).toHaveAttribute("title", "Copied")
  await expect(app.button("Copy as base64")).toBeVisible()
  expect(await pasted(app, page)).toContain("Filename: Ping.png")

  // The next response has not been saved.
  await app.url().fill("$base_url/picture")
  await app.button("Send").click()
  await expect.poll(() => isDrawn(app)).toBe(true)
  await expect(app.button("Open")).toHaveCount(0)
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
  await app.button("Show preview").click()
  await expect.poll(() => isDrawn(app)).toBe(true)
  await page.keyboard.press("m")
  await expect(picture(app)).toHaveCount(0)
})

test("switches an SVG between its picture and its source, and saves it", async ({
  app,
  page,
}) => {
  await receive(app, "/drawing")
  await expect.poll(() => isDrawn(app)).toBe(true)
  await app.button("Show source").click()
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
    app.response().getByRole("button", { name: "Headers" }),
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
    app.response().getByRole("button", { name: "Headers" }),
  ).toHaveAttribute("aria-pressed", "true")
})
