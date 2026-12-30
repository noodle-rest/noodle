import { expect, test, type App } from "./app"

test("shows a stream while it arrives", async ({ app }) => {
  await app.open("Ping")
  await app.fillUrl("$base_url/stream/events")
  await app.button("Send").click()
  const status = app.response().getByRole("status")
  await expect(status).toContainText("200 OK")
  await expect(app.response()).toContainText("Waiting for the response")
  const rows = app.response().getByRole("treeitem")
  // A pause after several parts must not hide the last one.
  for (const n of [1, 2, 3]) app.push(`data: ${n}\r\n\r\n`)
  await expect(rows).toHaveCount(3)
  await expect(status).toContainText("Receiving 33 B")

  await app.response().getByRole("button", { name: "Headers" }).click()
  await expect(
    app.response().getByRole("table", { name: "Received" }),
  ).toContainText("text/event-stream")
  await app.response().getByRole("button", { name: "Network" }).click()
  await expect(
    app.response().getByRole("table", { name: "Events" }),
  ).toContainText("127.0.0.1")
  await app.response().getByRole("button", { name: "Body" }).click()

  await app.button("Cancel").click()
  await expect(status).toContainText("Cancelled")
  await expect(rows).toHaveCount(3)
})

test("follows the raw text of a stream until the user scrolls up", async ({
  app,
}) => {
  await app.open("Ping")
  await app.fillUrl("$base_url/stream/events")
  await app.button("Send").click()
  await expect(app.response()).toContainText("200 OK")
  const send = (from: number) =>
    app.push(
      Array.from({ length: 200 }, (_, i) => `data: ${from + i}\n\n`).join(""),
    )
  const line = (n: number) =>
    app.response().getByText(`data: ${n}`, { exact: true })
  send(1)
  await app
    .response()
    .getByRole("button", { name: "Show raw response" })
    .click()
  await expect(line(200)).toBeInViewport()
  send(201)
  await expect(line(400)).toBeInViewport()

  const scroller = app.response().locator(".cm-scroller")
  await scroller.evaluate((element) => (element.scrollTop = 0))
  await expect(line(1)).toBeInViewport()
  send(401)
  await expect(app.response().getByRole("status")).toContainText("KB")
  const height = () => scroller.evaluate((element) => element.scrollHeight)
  const before = await height()
  send(601)
  await expect.poll(height).toBeGreaterThan(before)
  await expect(line(1)).toBeInViewport()
})

test("keeps the start of a slow JSON body in view, and formats it at the end", async ({
  app,
}) => {
  await app.open("Ping")
  await app.fillUrl("$base_url/stream/json")
  await app.button("Send").click()
  await expect(app.response()).toContainText("200 OK")
  const body = app.response().getByLabel("Response body")
  app.push(`[\n0,\n${"1,\n".repeat(300)}`)
  await expect(body).toContainText("0,")
  app.push(`2,\n${"1,\n".repeat(300)}{"last":true}]`)
  await expect(app.response().getByText("[", { exact: true })).toBeInViewport()
  app.endStream()
  await expect(app.response().getByRole("status")).toContainText(" in ")
  await expect(
    app.response().getByRole("button", { name: "Show raw response" }),
  ).toBeVisible()
})

/** Sends to an open stream, and waits for its headers. */
async function start(app: App, path: string) {
  await app.open("Ping")
  await app.fillUrl(`$base_url/stream/${path}`)
  await app.button("Send").click()
  await expect(app.response()).toContainText("200 OK")
}
const event = (n: number, name = "tick") =>
  `event: ${name}\nid: ${n}\ndata: {"n":${n}}\n\n`
const events = (from: number, count: number) =>
  Array.from({ length: count }, (_, i) => event(from + i)).join("")

test("opens an event with the mouse and the keyboard", async ({
  app,
  page,
}) => {
  await start(app, "events")
  app.push(": connected\n\n")
  await expect(app.response()).toContainText("Waiting for the first event")
  app.push(event(1) + event(2, "status") + "data: text\n\n")
  const row = app.response().getByRole("treeitem")
  await expect(row).toHaveCount(3)
  app.endStream()
  await expect(app.response().getByRole("status")).toContainText("Closed")
  await expect(app.response()).toContainText("3 events")

  // JSON has its colors also in a closed row, and other text has none.
  await expect(row.nth(0).locator("code .tok-propertyName")).toHaveText('"n"')
  await expect(row.nth(2).locator("code")).toHaveText("text")
  await expect(row.nth(2)).toContainText("4 B")

  await row.nth(1).getByText("status").click()
  await expect(row.nth(1)).toHaveAttribute("aria-expanded", "true")
  await expect(row.nth(1)).toContainText("id 2")
  await expect(row.nth(1).getByLabel("Message")).toContainText('"n": 2')
  await page.keyboard.press("Enter")
  await expect(row.nth(1)).toHaveAttribute("aria-expanded", "false")
  await page.keyboard.press("ArrowDown")
  await expect(row.nth(2)).toHaveAttribute("aria-selected", "true")
  await page.keyboard.press("Enter")
  await expect(row.nth(2).getByLabel("Message")).toHaveText("text")

  // The raw text, and back.
  await page.keyboard.press("m")
  await expect(app.response().getByLabel("Response body")).toContainText(
    ": connected",
  )
  await app
    .response()
    .getByRole("button", { name: "Show response as a list" })
    .click()
  await expect(row).toHaveCount(3)
})

test("follows the events until the user goes up, and counts the new ones", async ({
  app,
  page,
}) => {
  await start(app, "events")
  const row = (n: number) =>
    app.response().getByText(`{"n":${n}}`, { exact: true })
  app.push(events(1, 5000))
  await expect(row(5000)).toBeInViewport()
  // Only what is in view is on the page.
  expect(await app.response().getByRole("treeitem").count()).toBeLessThan(80)
  app.push(events(5001, 100))
  await expect(row(5100)).toBeInViewport()

  await app.response().getByRole("tree").focus()
  await page.keyboard.press("Home")
  await expect(row(1)).toBeInViewport()
  app.push(events(5101, 8))
  const button = app.response().getByRole("button", { name: "8 new events" })
  await expect(button).toBeVisible()
  await expect(row(1)).toBeInViewport()
  await button.click()
  await expect(row(5108)).toBeInViewport()
  await expect(button).toHaveCount(0)
  app.push(events(5109, 1))
  await expect(row(5109)).toBeInViewport()

  // What someone reads stays, and all of it is in view.
  await row(5109).click()
  await expect(app.response().getByLabel("Message")).toBeInViewport({
    ratio: 1,
  })
  app.push(events(5110, 50))
  await expect(
    app.response().getByRole("button", { name: /new events/ }),
  ).toBeVisible()
  await expect(row(5109)).toBeInViewport()
  await page.keyboard.press("End")
  await expect(row(5159)).toBeInViewport()
})

test("keeps the last event in view when its scroll is seen at once", async ({
  app,
  page,
}) => {
  // On a slow computer, this comes before the list is drawn again.
  await page.addInitScript(() => {
    const { scrollTo } = Element.prototype
    Element.prototype.scrollTo = function (...args: unknown[]) {
      scrollTo.apply(this, args as [number, number])
      queueMicrotask(() => this.dispatchEvent(new Event("scroll")))
    }
  })
  await page.reload()
  await start(app, "events")
  const row = (n: number) =>
    app.response().getByText(`{"n":${n}}`, { exact: true })
  app.push(events(1, 100))
  await row(100).click()
  await expect(app.response().getByLabel("Message")).toBeInViewport({
    ratio: 1,
  })
  app.push(events(101, 50))
  await expect(
    app.response().getByRole("button", { name: /new events/ }),
  ).toBeVisible()
  await expect(row(100)).toBeInViewport()
  await page.keyboard.press("End")
  await expect(row(150)).toBeInViewport()
})

test("filters the events of a stream", async ({ app, page }) => {
  await start(app, "events")
  app.push(event(1) + event(2, "status") + event(3))
  const row = app.response().getByRole("treeitem")
  await expect(row).toHaveCount(3)
  await app.response().getByRole("tree").focus()
  await page.keyboard.press("/")
  await page.keyboard.type("TICK")
  await expect(row).toHaveCount(2)
  await expect(app.response()).toContainText("2 of 3 events")
  // Also those that come later.
  app.push(event(4) + event(5, "status"))
  await expect(row).toHaveCount(3)
  await page.keyboard.press("Enter")
  await page.keyboard.press("End")
  await expect(row.nth(2)).toHaveAttribute("aria-selected", "true")

  await page.keyboard.press("/")
  await page.keyboard.press("Escape")
  await expect(row).toHaveCount(5)
  await app
    .response()
    .getByRole("button", { name: /^Filter/ })
    .click()
  await page.keyboard.type("gone")
  await expect(app.response()).toContainText("No event contains this text.")
  await app.response().getByRole("button", { name: "Close filter" }).click()
  await expect(row).toHaveCount(5)
})

test("selects a row in view when the filter hides the selected one", async ({
  app,
  page,
}) => {
  await start(app, "events")
  app.push(event(0, "status") + events(1, 60))
  const row = app.response().getByRole("treeitem")
  const list = app.response().getByRole("tree")
  await list.focus()
  await page.keyboard.press("Home")
  // Open rows are higher, so later rows are further down.
  for (let n = 5; n >= 0; n--) {
    await row.nth(n).locator("code").first().click()
    await expect(row.nth(n).getByLabel("Message")).toBeVisible()
  }
  await list.focus()
  await page.keyboard.press("/")
  await page.keyboard.type("tick")
  await page.keyboard.press("Enter")
  await expect(app.response()).toContainText("60 of 61 events")
  await row
    .filter({ hasText: '{"n":7}' })
    .evaluate((element) => element.scrollIntoView({ block: "start" }))
  await list.focus()
  await page.keyboard.press("ArrowDown")
  await expect(list.locator('[aria-selected="true"]')).toHaveText(
    /\{"n":[67]\}/,
  )
})

test("lists the lines of NDJSON, and marks the invalid ones", async ({
  app,
}) => {
  await start(app, "lines")
  const row = app.response().getByRole("treeitem")
  app.push('{"id":1}\n{"id":\n{"id"')
  await expect(row).toHaveCount(2)
  await expect(app.response()).toContainText("2 lines, 1 invalid")
  await expect(row.nth(1)).toContainText("Invalid JSON")
  app.push(":3}")
  app.endStream()
  // The last line needs no line break.
  await expect(row).toHaveCount(3)
  await row.nth(1).getByText("Invalid JSON").click()
  await expect(row.nth(1).getByLabel("Message")).toContainText('{"id":')
  await row.nth(2).getByText('{"id":3}').click()
  await expect(row.nth(2).getByLabel("Message")).toContainText('"id": 3')
})

test("shows a stream of the timeline as a list", async ({ app, page }) => {
  await app.open("Ping")
  await app.fillUrl("$base_url/stream/events")
  await app.button("Send").click()
  await expect(app.response()).toContainText("200 OK")
  app.push('event: price\ndata: {"id":7}\n\ndata: second\n\n')
  app.endStream()
  await expect(app.response()).toContainText("Closed")
  await app
    .response()
    .getByRole("button", { name: /^Timeline/ })
    .click()
  await app.response().getByRole("listitem").getByRole("button").click()

  const entry = page.getByRole("dialog")
  const rows = entry.getByRole("treeitem")
  await expect(rows).toHaveCount(2)
  // The history does not save when an event came, so its number shows.
  await expect(rows.first()).toContainText(/^1price\{"id":7\}/)

  // What shows has the focus, not the tabs.
  await expect(entry.locator(".pane :focus, .pane:focus")).toHaveCount(1)
  // The arrows show other entries, or move in the list once Tab enters it.
  await page.keyboard.press("Tab")
  await page.keyboard.press("ArrowDown")
  await expect(rows.first()).toHaveAttribute("aria-selected", "true")

  // Enter and Escape in the filter do not close the window.
  await page.keyboard.press("/")
  await page.keyboard.type("second")
  await expect(rows).toHaveCount(1)
  await page.keyboard.press("Enter")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("Enter")
  await expect(rows.getByLabel("Message")).toContainText("second")
  await entry.getByRole("textbox", { name: "Filter events" }).click()
  await page.keyboard.press("Escape")
  await expect(rows).toHaveCount(2)

  await page.keyboard.press("m")
  const raw = entry.getByLabel("Saved response body")
  await expect(raw).toContainText("event: price")
  await entry.getByRole("button", { name: "Copy body" }).click()
  await expect(entry.getByRole("button", { name: "Copied" })).toBeVisible()
  await expect(entry.getByRole("button", { name: "Copy body" })).toBeVisible()
  await entry.getByRole("button", { name: "Show response as a list" }).click()
  await expect(rows).toHaveCount(2)
  // The keys of the window still work after the switch.
  await page.keyboard.press("ArrowRight")
  await expect(entry).toContainText("The request has no body.")
  await page.keyboard.press("Escape")
  await expect(entry).toHaveCount(0)
})
