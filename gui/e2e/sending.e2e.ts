import { expect, test } from "./app"

test("sends the unsaved request and shows the response", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  await app.url().fill("$base_url/draft")
  await app.button("Send").click()
  await expect(app.response().getByRole("status")).toContainText("200 OK")
  await expect(app.response().getByLabel("Response body")).toContainText(
    '"path": "/draft"',
  )
  expect(await app.read("ping.yml")).toContain("$base_url/ping")

  const tab = (name: string) =>
    app.response().getByRole("button", { name }).click()
  await tab("Headers")
  await expect(
    app.response().getByRole("table", { name: "Received" }),
  ).toContainText("application/json")
  for (const name of ["Received", "Sent"]) {
    const table = app.response().getByRole("table", { name })
    const count = await table.getByRole("row").count()
    await expect(table.locator("caption")).toHaveText(`${name}${count}`)
  }
  await tab("Network")
  await expect(
    app.response().getByRole("table", { name: "Events" }),
  ).toContainText("127.0.0.1")
  await expect(app.response().getByLabel("1 passed")).toHaveText("1")
  await tab("Results")
  await expect(app.response().getByRole("listitem")).toContainText(
    "Passedstatus equals 200",
  )
  await tab("Timeline")
  const entry = app.response().getByRole("button", { name: /\/draft/ })
  await expect(entry).toHaveCount(1)
  await entry.click()
  await expect(app.response().getByLabel("Saved response body")).toContainText(
    "/draft",
  )

  // The history is on disk, so it survives a restart.
  await page.reload()
  await expect(entry).toBeVisible()
})

test("sends a JSON body with the keyboard", async ({ app, page }) => {
  await app.write(
    "ping.yml",
    'name: Ping\nmethod: POST\nurl: $base_url/ping\nbody_type: json\nbody: "{}"\n',
  )
  await app.open("Ping")
  await page.keyboard.press("g")
  await page.keyboard.press("b")
  await app.request().getByLabel("Request body").fill('{"a": 1}')
  await page.keyboard.press("Meta+Enter")
  await expect(app.response().getByLabel("Response body")).toContainText(
    '\\"a\\": 1',
  )
})

test("shows a failed assertion", async ({ app }) => {
  await app.write(
    "ping.yml",
    (await app.read("ping.yml")).replace("200", "404"),
  )
  await app.open("Ping")
  await app.button("Send").click()
  await expect(app.response().getByLabel("1 failed")).toHaveText("1")
  await app.response().getByRole("button", { name: "Results" }).click()
  await expect(app.response().getByRole("listitem")).toContainText(
    "Failedstatus equals 404",
  )
})

test("cancels a request", async ({ app }) => {
  await app.open("Ping")
  await app.url().fill("$base_url/slow")
  await app.button("Send").click()
  await expect(app.response()).toContainText("Waiting for the response")
  await app.button("Cancel").click()
  await expect(app.response()).toContainText("Request cancelled")
  await app.url().fill("$base_url/fast")
  await app.button("Send again").click()
  await expect(app.response()).toContainText("200 OK")
})

test("cancels a request with the key that sends it", async ({ app, page }) => {
  await app.open("Ping")
  await app.url().fill("$base_url/slow")
  await page.keyboard.press("Meta+Enter")
  await expect(app.response()).toContainText("Waiting for the response")
  await expect(app.button("Cancel")).toBeVisible()
  await page.keyboard.press("Meta+Enter")
  await expect(app.response()).toContainText("Request cancelled")
})

test("sends once while the key is held", async ({ app, page }) => {
  await app.open("Ping")
  await app.url().fill("$base_url/slow")
  await page.keyboard.down("Meta")
  await page.keyboard.down("Enter")
  await expect(app.response()).toContainText("Waiting for the response")
  await page.keyboard.down("Enter") // Playwright sends it as a repeat.
  await page.keyboard.up("Enter")
  await page.keyboard.up("Meta")
  await expect(app.button("Cancel")).toBeVisible()
  await expect(app.response()).toContainText("Waiting for the response")
})

test("shows the steps and events of a redirect", async ({ app, page }) => {
  await app.open("Ping")
  await app.url().fill("$base_url/moved")
  await page.keyboard.press("Meta+Enter")
  await expect(app.response().getByRole("status")).toContainText("200 OK")
  await app.response().getByRole("button", { name: "Network" }).click()
  const timing = app.response().getByRole("region", { name: "Timing" })
  await expect(timing.getByRole("listitem")).toContainText([
    "Earlier",
    "Waiting",
    "Download",
  ])
  const steps = await timing.getByRole("listitem").count()
  await expect(timing.getByRole("heading")).toHaveText(`Timing${steps}`)
  await expect(
    app.response().getByRole("table", { name: "Summary" }),
  ).toContainText(/Redirects302 in .* → 200 in /)
  const events = app.response().getByRole("table", { name: "Events" })
  await expect(events.locator("tbody")).toHaveCount(2)
  await expect(events.locator("tbody").last()).toContainText("/ping")
  await expect(events).not.toContainText("Proxy: direct")
})

test("explains why there is no response", async ({ app, page }) => {
  await app.write(".environments/down.env", "base_url=http://127.0.0.1:1\n")
  await app.write(
    "settings.yml",
    (await app.read("settings.yml")).replace("local", "down"),
  )
  await page.reload()
  await app.open("Ping")
  await app.button("Send").click()
  await expect(app.response().getByRole("alert")).toContainText("No response")
  await app.button("Switch environment").click()
  await page.getByRole("option", { name: "local" }).click()
  await app.button("Try again").click()
  await expect(app.response()).toContainText("200 OK")
})

test("copies the response body", async ({ app, page }) => {
  await app.open("Ping")
  await app.button("Send").click()
  await expect(app.response()).toContainText("200 OK")
  await page.keyboard.press("g")
  await page.keyboard.press("r")
  await page
    .getByRole("contentinfo")
    .getByRole("button", { name: "copy" })
    .click()
  await expect(page.getByRole("contentinfo")).toContainText("copied")
  await app.url().click()
  await page.keyboard.press("Meta+a")
  await page.keyboard.press("Meta+v")
  await expect(app.url()).toContainText('"path":"/ping"')
})
