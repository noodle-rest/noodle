import type { Locator } from "@playwright/test"
import { expect, test } from "./app"

test("sends the unsaved request and shows the response", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  const badge = (name: string) =>
    app.response().getByRole("button", { name }).locator("small")
  const timeline = app
    .response()
    .getByRole("button", { name: "Timeline", exact: true })
  await expect(timeline).toHaveAttribute("title", "Timeline")
  await app.fillUrl("$base_url/draft")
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
  const received = app.response().getByRole("table", { name: "Received" })
  await expect(badge("Headers")).toHaveText(
    String(await received.getByRole("row").count()),
  )
  // Without opening the tab.
  await expect(timeline).toHaveAttribute("title", "Timeline (1)")
  await app.button("Send").click()
  await expect(timeline).toHaveAttribute("title", "Timeline (2)")
  await tab("Network")
  await expect(
    app.response().getByRole("table", { name: "Events" }),
  ).toContainText("127.0.0.1")
  await expect(app.response().getByLabel("1 passed")).toHaveText("1")
  await tab("Results")
  await expect(app.response().getByRole("listitem")).toContainText(
    "status equals 200",
  )
  await tab("Timeline")
  const entry = app.response().getByRole("button", { name: /\/draft/ })
  await expect(entry).toHaveCount(2)
  await entry.first().click()
  await expect(page.getByLabel("Saved response body")).toContainText("/draft")
  await page.keyboard.press("Escape")

  // The history is on disk, so it survives a restart.
  await page.reload()
  await expect(entry).toHaveCount(2)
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
    "status equals 404got 200",
  )
})

test("keeps the numbers of the tabs during a send", async ({ app }) => {
  await app.open("Ping")
  await app.button("Send").click()
  const badges = app.response().locator(".tabs small")
  await expect(badges).toHaveCount(2)
  const before = await badges.allTextContents()
  await app.fillUrl("$base_url/slow")
  await app.button("Send").click()
  await expect(app.button("Cancel")).toBeVisible()
  expect(await badges.allTextContents()).toEqual(before)
  await app.button("Cancel").click()
  // Without a response: the check that did not run, and the history.
  await expect(badges).toHaveText(["1"])
  await expect(
    app.response().getByRole("button", { name: "Timeline" }),
  ).toHaveAttribute("title", "Timeline (2)")
})

test("cancels a request", async ({ app }) => {
  await app.open("Ping")
  await app.fillUrl("$base_url/slow")
  await app.button("Send").click()
  await expect(app.response()).toContainText("Waiting for the response")
  await app.button("Cancel").click()
  await expect(app.response()).toContainText("Request cancelled")
  await app.fillUrl("$base_url/fast")
  await app.button("Send again").click()
  await expect(app.response()).toContainText("200 OK")
})

test("cancels a request with the key that sends it", async ({ app, page }) => {
  await app.open("Ping")
  await app.fillUrl("$base_url/slow")
  await page.keyboard.press("Meta+Enter")
  await expect(app.response()).toContainText("Waiting for the response")
  await expect(app.button("Cancel")).toBeVisible()
  await page.keyboard.press("Meta+Enter")
  await expect(app.response()).toContainText("Request cancelled")
})

test("shows a tip in the tabs that are empty before a send", async ({
  app,
}) => {
  await app.open("Ping")
  const tip = app.response().locator(".tip")
  const open = (name: string) =>
    app.response().getByRole("button", { name }).click()
  const tabs = ["Headers", "Network", "Cookies", "Results", "Timeline", "Body"]
  for (const name of tabs) {
    await open(name)
    await expect(tip).toHaveText(/\S/)
  }
  await app.fillUrl("$base_url/slow")
  await app.button("Send").click()
  await expect(app.response()).toContainText("Waiting for the response")
  await expect(tip).toHaveCount(0)
  await app.button("Cancel").click()
  await expect(app.response()).toContainText("Request cancelled")
  for (const name of tabs) {
    await open(name)
    await expect(tip).toHaveCount(0)
  }
})

test("explains a failed request in every tab without content", async ({
  app,
}) => {
  await app.open("Ping")
  await app.fillUrl("$base_url/$missing")
  await app.button("Send").click()
  for (const name of ["Body", "Headers", "Network", "Cookies", "Results"]) {
    await app.response().getByRole("button", { name }).click()
    await expect(app.response().getByRole("alert")).toHaveCount(1)
    await expect(app.response()).toContainText("missing has no value")
    await expect(app.button("Add it to local")).toBeVisible()
  }
})

test("shows how long a request already takes", async ({ app }) => {
  await app.open("Ping")
  const status = app.response().getByRole("status")
  const seconds = async () =>
    parseFloat((await status.locator("time").textContent())!)
  await app.button("Send").click()
  await expect(status).toContainText("200 OK")
  await app.fillUrl("$base_url/slow")
  await app.button("Send").click()
  await expect(status).toContainText("Sending")
  await expect(status).toContainText(/last time \d+ ms/)
  await expect.poll(seconds).toBeGreaterThan(0.3)
  await app.button("Cancel").click()
  await expect(status).not.toContainText("Sending")

  await app.fillUrl("$base_url/stream/events")
  await app.button("Send").click()
  await expect(status).toContainText("Receiving")
  await expect.poll(seconds).toBeGreaterThan(0.1)
  await app.button("Cancel").click()
  await expect(status).toContainText("Cancelled")
})

test("sends once while the key is held", async ({ app, page }) => {
  await app.open("Ping")
  await app.fillUrl("$base_url/slow")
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
  await app.fillUrl("$base_url/moved")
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
  await expect(app.response().getByRole("alert")).toContainText(
    "Connection refused by 127.0.0.1:1",
  )
  await app.button("Switch environment").click()
  await page.getByRole("option", { name: "local" }).click()
  await app.button("Try again").click()
  await expect(app.response()).toContainText("200 OK")
})

test("adds the variable that a request misses, with the mouse and the keyboard", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  const alert = app.response().getByRole("alert")
  const row = page.locator(".kv", { has: page.locator(":focus") })
  const steps = [
    ["one", () => app.button("Add it to local").click()],
    ["two", () => page.keyboard.press("F3")],
  ] as const
  for (const [name, add] of steps) {
    await app.fillUrl(`$base_url/$${name}`)
    await page.keyboard.press("Meta+Enter")
    await expect(alert).toContainText(`${name} has no value`)
    await expect(alert).toContainText("The URL uses it")
    await add()
    // The cursor is in its value.
    await expect(row.getByLabel("Name")).toHaveValue(name)
    await page.keyboard.type("ping")
    await page.keyboard.press("Meta+s")
    await expect(app.unsaved("local")).toBeHidden()
    expect(await app.read(".environments/local.env")).toContain(`${name}=ping`)
    // Escape keeps what is saved, and then closes the editor.
    await page.keyboard.press("Escape")
    await expect(row.getByLabel("Value")).toHaveCount(0)
    await expect(app.unsaved("local")).toBeHidden()
    await page.keyboard.press("Escape")
    await expect(alert).toBeVisible()
    await app.button("Send").click()
    await expect(app.response()).toContainText("200 OK")
  }
})

test("turns on the variable that a request misses", async ({ app, page }) => {
  await app.write(".environments/local.env", `base_url=${app.api}\n#key=ping\n`)
  await page.reload()
  await app.open("Ping")
  await app.fillUrl("$base_url/$key")
  await app.button("Send").click()
  await app.button("Add it to local").click()
  await expect(page.getByLabel("Use key")).toBeChecked()
  await expect(page.getByLabel("Name", { exact: true }).nth(2)).toHaveValue("")
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("local")).toBeHidden()
  expect(await app.read(".environments/local.env")).toMatch(/^key=ping$/m)
})

test("offers to send again after the environment changed", async ({
  app,
  page,
}) => {
  await app.write(
    ".environments/other.env",
    `base_url=${app.api}\nroute=ping\n`,
  )
  await page.reload()
  await app.open("Ping")
  await app.fillUrl("$base_url/$route")
  await app.button("Send").click()
  await app.button("Switch environment").click()
  await page.getByRole("option", { name: "other" }).click()
  // It was the other one that did not have it.
  await expect(app.response().getByRole("alert")).toContainText(
    "the environment local does not have it",
  )
  await expect(app.button("Add it to local")).toHaveCount(0)
  await app.button("Try again").click()
  await expect(app.response()).toContainText("200 OK")
})

test("asks for an environment when none is active", async ({ app, page }) => {
  await app.write(
    "settings.yml",
    (await app.read("settings.yml")).replace("environment: local\n", ""),
  )
  await page.reload()
  await app.open("Ping")
  await app.button("Send").click()
  await expect(app.response().getByRole("alert")).toContainText(
    "no environment is active",
  )
  await app.button("Switch environment").click()
  await page.getByRole("option", { name: "local" }).click()
  await app.button("Send").click()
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

test("reads the history in a window", async ({ app, page }) => {
  await app.write(
    "ping.yml",
    "name: Ping\nmethod: POST\nurl: $base_url/ping\nbody_type: json\nbody: '{\"a\":1}'\nassert:\n  - expression: status\n    operator: equals\n    value: 201\n",
  )
  await app.open("Ping")
  await app.response().getByRole("button", { name: "Timeline" }).click()
  const rows = app.response().getByRole("listitem").getByRole("button")
  for (const [index, path] of ["first", "second", "third"].entries()) {
    await app.fillUrl(`$base_url/${path}`)
    await page.keyboard.press("Meta+Enter")
    await expect(rows).toHaveCount(index + 1)
  }
  // The newest is first, and its failed check shows in spite of its status.
  await expect(rows.first()).toContainText("/third")
  await expect(rows.first().getByLabel("1 failed")).toBeVisible()

  await rows.first().focus()
  await page.keyboard.press("Enter")
  const window = page.getByRole("dialog")
  const body = window.getByLabel("Saved response body")
  await expect(body).toContainText("/third")
  await expect(window.getByRole("button", { name: "Newer" })).toBeDisabled()
  await page.keyboard.press("ArrowDown")
  await expect(body).toContainText("/second")
  await window.getByRole("button", { name: "Older" }).click()
  await expect(body).toContainText("/first")
  await expect(window.getByRole("button", { name: "Older" })).toBeDisabled()
  await page.keyboard.press("ArrowUp")
  await expect(body).toContainText("/second")

  // In a body, the arrows move its cursor.
  await body.click()
  await page.keyboard.press("ArrowUp")
  await expect(body).toContainText("/second")

  await window.getByRole("button", { name: "Request", exact: true }).click()
  await expect(window.getByLabel("Saved request body")).toContainText('"a": 1')
  await page.keyboard.press("ArrowRight")
  await expect(window.getByRole("table", { name: "Received" })).toContainText(
    "content-type",
  )
  await expect(window.getByRole("table", { name: "Sent" })).toContainText(
    "Host",
  )
  await page.keyboard.press("ArrowRight")
  await expect(window.getByRole("listitem")).toContainText(
    "status equals 201got 200",
  )
  await page.keyboard.press("ArrowRight")
  await expect(window.getByRole("table", { name: "Events" })).toBeVisible()

  // The row of the last one is selected, not the one that opened the window.
  await page.keyboard.press("Escape")
  await expect(window).toHaveCount(0)
  await expect(rows.nth(1)).toBeFocused()
})

test("shows what the scripts wrote, in the pane and in the history", async ({
  app,
  page,
}) => {
  await app.write(
    "ping.yml",
    'name: Ping\nmethod: GET\nurl: $base_url/ping\nscripts:\n  pre: console.log("hello from a script")\n',
  )
  await app.open("Ping")
  await app.button("Send").click()
  // The counts that come with the response move the tabs.
  await expect(app.response()).toContainText("200 OK")
  await app
    .response()
    .getByRole("button", { name: /^Results/ })
    .click()
  const scripts = page.getByRole("region", { name: "Scripts" })
  await expect(scripts.getByLabel("Console")).toHaveText("hello from a script")
  await app.response().getByRole("button", { name: "Timeline" }).click()
  await app.response().getByRole("listitem").getByRole("button").click()
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /^Results/ })
    .click()
  await expect(scripts.getByLabel("Console")).toHaveText("hello from a script")
})

test("shows a send without a response in the timeline", async ({ app }) => {
  await app.open("Ping")
  await app.fillUrl("http://127.0.0.1:1")
  await app.button("Send").click()
  const timeline = app.response().getByRole("button", { name: /^Timeline/ })
  await expect(timeline).toHaveAttribute("title", "Timeline (1)")
  await timeline.click()
  await app.response().getByRole("listitem").getByRole("button").click()
  await expect(app.dialog(/20\d\d/)).toContainText("There was no response.")
})

test("does not show a body that was not sent", async ({ app }) => {
  // An older entry, saved with the body that the request still had.
  await app.write(
    ".timeline/ping.yml",
    `- timestamp: 1767268800000
  ok: true
  request:
    id: ping
    name: Ping
    method: POST
    url: ${app.api}/ping
    headers: []
    params: []
    bodyType: none
    body: never sent
  response:
    status: 200
    statusText: OK
    headers: {}
    body: "{}"
    timeMs: 1
    size: 2
`,
  )
  await app.open("Ping")
  await app.response().getByRole("button", { name: "Timeline" }).click()
  await app.response().getByRole("listitem").getByRole("button").click()
  const window = app.dialog(/2026/)
  await window.getByRole("button", { name: "Request" }).click()
  await expect(window).toContainText("The request has no body.")
})

test("compares two sends of the history", async ({ app, page }) => {
  await app.open("Ping")
  await app.response().getByRole("button", { name: "Timeline" }).click()
  const items = app.response().getByRole("listitem")
  const rows = items.getByRole("button")
  for (const [index, path] of ["one", "second", "third"].entries()) {
    await app.fillUrl(`$base_url/${path}`)
    await page.keyboard.press("Meta+Enter")
    await expect(rows).toHaveCount(index + 1)
  }
  await rows.first().focus()
  await page.keyboard.press("Space")
  await expect(items.first().getByRole("checkbox")).toBeChecked()
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await items.last().getByRole("checkbox").click()
  await page.keyboard.press("c")
  const window = app.dialog("Compare responses")
  // The older one is first, whichever was selected first.
  await expect(window.locator(".minus")).toContainText("/one")
  await expect(window.locator(".plus")).toContainText("/third")
  await expect(window.locator("mark").first()).toBeVisible()
  await page.keyboard.press("ArrowDown")
  await expect(
    window.getByRole("button", { name: "Next change" }),
  ).toBeDisabled()
  await page.keyboard.press("ArrowRight")
  await expect(window).toContainText("content-length:")
  await page.keyboard.press("Escape")
  await expect(window).toBeHidden()

  // A third one takes the place of the one that was selected first.
  await items.nth(1).getByRole("checkbox").click()
  await expect(items.first().getByRole("checkbox")).not.toBeChecked()
  await app.response().getByRole("button", { name: "Compare 2" }).click()
  await expect(window.locator(".plus")).toContainText("/second")

  // Without a response, there is no status whose line the button can share.
  await page.reload()
  await app.open("Ping")
  await items.first().getByRole("checkbox").click()
  await items.last().getByRole("checkbox").click()
  const bottom = async (it: Locator) => {
    const { y, height } = (await it.boundingBox())!
    return y + height
  }
  const compare = app.response().getByRole("button", { name: "Compare 2" })
  await expect(compare).toBeVisible()
  expect(await bottom(compare)).toBeLessThan(await bottom(app.response()))
})

test("compares long bodies up to their end", async ({ app, page }) => {
  const lines = (changed: string) =>
    Array.from({ length: 3000 }, (_, at) => (at % 6 ? "s" : changed))
  const entry = (timestamp: number, changed: string) =>
    `- timestamp: ${timestamp}
  request: {}
  response:
    status: 200
    headers: {}
    size: 6000
    timeMs: 1
    body: |-
${lines(changed)
  .map((line) => `      ${line}\n`)
  .join("")}`
  await app.write(".timeline/ping.yml", entry(2, "b") + entry(1, "a"))
  await page.reload()
  await app.open("Ping")
  await app.response().getByRole("button", { name: "Timeline" }).click()
  const items = app.response().getByRole("listitem")
  await items.first().getByRole("checkbox").click()
  await items.last().getByRole("checkbox").click()
  await page.keyboard.press("c")
  const window = app.dialog("Compare responses")
  const last = window.locator('[data-change="499"]')
  await expect(window.locator(".minus").first()).toBeVisible()
  await expect(last).toHaveCount(0)
  // The end of what is there brings the rest.
  await window.locator(".same").last().scrollIntoViewIfNeeded()
  await expect(last).toHaveCount(1)
  await page.keyboard.press("Escape")
  await page.keyboard.press("c")
  await expect(last).toHaveCount(0)
  await page.keyboard.press("ArrowUp")
  await expect(last).toBeInViewport()
  await expect(last).toHaveAttribute("aria-current", "true")
})
