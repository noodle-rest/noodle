import type { Page } from "@playwright/test"
import { expect, test, type App } from "./app"

const tab = (app: App, name: string) =>
  app.response().getByRole("button", { name: new RegExp(`^${name}`) })

/** Sends the request, which has a check, and opens a tab of its response. */
async function openTab(app: App, name: string) {
  await app.write(
    "ping.yml",
    "name: Ping\nmethod: GET\nurl: $base_url/ping\nassert:\n  - { expression: status, operator: equals, value: 200 }\n",
  )
  await app.open("Ping")
  await app.button("Send").click()
  await expect(app.response()).toContainText("200 OK")
  await tab(app, name).click()
}
/** What was copied. The engine lets a page only paste it, not read it. */
async function pasted(app: App, page: Page) {
  await app.fillUrl("")
  await page.keyboard.press("Meta+v")
  await expect(app.url()).not.toHaveText("")
  return app.url().innerText()
}
test("copies the headers with the mouse", async ({ app, page }) => {
  await openTab(app, "Headers")
  // Only the body has the other buttons.
  await expect(app.response().locator(".toolbar button")).toHaveCount(1)
  await app.button("Copy headers").click()
  await expect(app.button("Copied")).toBeVisible()
  // Another tab was not copied.
  await tab(app, "Network").click()
  await expect(app.button("Copy network details")).toBeVisible()
  await tab(app, "Body").click()
  await expect(app.button("Copy body")).toBeVisible()
  expect(await pasted(app, page)).toContain("Received")
})

test("copies the open tab with the keyboard", async ({ app, page }) => {
  await openTab(app, "Results")
  await page.keyboard.press("Meta+Alt+b")
  await expect(page.getByRole("contentinfo")).toContainText("copied")
  await expect(app.button("Copied")).toBeVisible()
  // Both go back to normal after a moment.
  await expect(app.button("Copy results")).toBeVisible()
  await expect(page.getByRole("contentinfo")).not.toContainText("copied")
  expect(await pasted(app, page)).toContain("✓ status equals 200: 200")
})

test("counts and copies the cookies of both directions", async ({
  app,
  page,
}) => {
  await app.write(
    "ping.yml",
    "name: Ping\nmethod: GET\nurl: $base_url/cookies\nheaders:\n  Cookie: old=1\n",
  )
  await app.open("Ping")
  await app.button("Send").click()
  await expect(tab(app, "Cookies").locator("small")).toHaveText("3")
  await tab(app, "Cookies").click()
  await app.button("Copy cookies").click()
  expect(await pasted(app, page)).toContain("theme=dark")
})

test("has no buttons on an empty tab", async ({ app }) => {
  await openTab(app, "Cookies")
  await expect(app.response()).toContainText("No cookies were sent")
  await expect(tab(app, "Cookies").locator("small")).toHaveCount(0)
  await expect(app.response().locator(".toolbar button")).toHaveCount(0)
  // The entries of the timeline have buttons of their own.
  await tab(app, "Timeline").click()
  await expect(app.response().getByRole("listitem")).toHaveCount(1)
  await expect(app.response().locator(".toolbar button")).toHaveCount(0)
})

test("has the same controls in an entry of the timeline", async ({
  app,
  page,
}) => {
  await openTab(app, "Timeline")
  await app.response().getByRole("listitem").getByRole("button").click()
  const entry = page.getByRole("dialog")
  const button = (name: string | RegExp) => entry.getByRole("button", { name })
  const body = entry.getByLabel("Saved response body")
  await expect(body).toContainText('"path": "/ping"')
  await button("Show raw response").click()
  await expect(body).toContainText('"path":"/ping"')
  await page.keyboard.press("Meta+Alt+f")
  await expect(body).toContainText('"path": "/ping"')
  await page.keyboard.press("m")
  await expect(entry.getByRole("treeitem")).toHaveCount(4)
  await page.keyboard.press("m")
  // Enter and Escape in the filter do not close the window.
  await page.keyboard.press("/")
  await page.keyboard.type("$.path")
  await expect(entry).toContainText("1 match")
  await page.keyboard.press("Enter")
  await expect(body).not.toContainText("method")
  await entry.getByRole("textbox", { name: "Filter with JSONPath" }).click()
  await page.keyboard.press("Escape")
  await expect(body).toContainText("method")

  await expect(button("Search body")).toHaveCount(0)
  await body.click()
  await page.keyboard.press("Meta+f")
  await expect(entry.locator(".cm-panel")).toHaveCount(1)
  await page.keyboard.type("path")
  await page.keyboard.press("Enter")
  await page.keyboard.press("Escape")
  await expect(entry.locator(".cm-panel")).toHaveCount(0)
  await expect(body).toBeVisible()

  await expect(button(/^Headers/).locator("small")).toHaveText(/^\d+$/)
  for (const [tab, name] of [
    ["Headers", "Copy headers"],
    ["Results", "Copy results"],
    ["Network", "Copy network details"],
  ] as const) {
    await button(new RegExp(`^${tab}`)).click()
    await expect(button(name)).toBeVisible()
    await page.keyboard.press("Meta+Alt+b")
    await expect(button("Copied")).toBeVisible()
  }
  await page.keyboard.press("Escape")
  await expect(entry).toHaveCount(0)
  expect(await pasted(app, page)).toContain("Events")
})
