import { execFileSync } from "node:child_process"
import { dirname, join } from "node:path"
import { rm, stat } from "node:fs/promises"
import { expect, test, type App } from "./app"

/** Presses a row and moves to another one; `at` is the height in it, from 0 to 1. */
async function drag(app: App, name: string, over: string, at: number) {
  const { mouse } = app.page
  await app.row(name).hover()
  await mouse.down()
  const box = (await app.row(over).boundingBox())!
  await mouse.move(box.x + 60, box.y + box.height * at, { steps: 5 })
}
const names = (app: App) => app.page.locator("nav .row .name")
const request = (name: string) =>
  `name: ${name}\nmethod: GET\nurl: $base_url/${name}\n`

test("drags requests to another place and into folders", async ({
  app,
  page,
}) => {
  await app.write("alpha.yml", `# Mine\n${request("Alpha")}`)
  await app.write("beta.yml", request("Beta"))
  await page.reload()
  await expect(names(app)).toHaveText(["users", "Alpha", "Beta", "Ping"])
  await app.open("Ping")
  await app.fillUrl("$base_url/draft")

  await drag(app, "Ping", "Beta", 0.2)
  await expect(page.locator("li.drop-above")).toHaveText(/Beta/)
  await expect(page.locator(".drag-label")).toHaveText("Ping")
  await page.mouse.up()
  await expect(names(app)).toHaveText(["users", "Alpha", "Ping", "Beta"])
  expect(await app.read("alpha.yml")).toBe(
    `# Mine\nname: Alpha\nseq: 1\nmethod: GET\nurl: $base_url/Alpha\n`,
  )
  // The end of the drag is no click, and the unsaved changes stay.
  await expect(page.getByRole("main", { name: "Ping" })).toBeVisible()
  await expect(app.unsaved("Ping")).toBeVisible()
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("Ping")).toBeHidden()
  const saved = await app.read("ping.yml")
  expect(saved).toContain("seq: 2")
  expect(saved).toContain("/draft")

  // Escape leaves it where it was, and so does its own place.
  await drag(app, "Beta", "Alpha", 0.2)
  await expect(page.locator("li.drop-above")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.locator(".drag-label")).toBeHidden()
  await page.mouse.up()
  await drag(app, "Beta", "Ping", 0.8)
  await expect(page.locator(".drag-label")).toBeVisible()
  await expect(page.locator("[class*=drop-]")).toHaveCount(0)
  await page.mouse.up()
  await expect(names(app)).toHaveText(["users", "Alpha", "Ping", "Beta"])

  // The open request stays open in its new folder, with its draft.
  await app.fillUrl("$base_url/again")
  await drag(app, "Ping", "users", 0.5)
  await expect(page.locator("li.drop-in")).toHaveText(/users/)
  await page.mouse.up()
  await expect(names(app)).toHaveText([
    "users",
    "List users",
    "Ping",
    "Alpha",
    "Beta",
  ])
  await expect(app.url()).toHaveText("$base_url/again")
  await expect(app.unsaved("Ping")).toBeVisible()
  await expect(app.row("Ping")).toHaveAttribute("aria-current", "true")
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("Ping")).toBeHidden()
  expect(await app.read("users/ping.yml")).toContain("/again")
  await expect(stat(join(app.dir, "ping.yml"))).rejects.toThrow()
  await page.reload()
  await expect(page.getByRole("main", { name: "Ping" })).toBeVisible()
})

test("drags folders into others, which open under the pointer", async ({
  app,
  page,
}) => {
  await app.write("admins/deep/get.yml", request("Get admin"))
  await app.write("zoo/folder.yml", "meta:\n  name: Zoo\n")
  await page.reload()
  await expect(names(app)).toHaveText(["admins", "users", "Zoo", "Ping"])
  await app.open("users")
  await page
    .getByRole("region", { name: "Folder" })
    .getByRole("button", { name: /^Auth/ })
    .click()

  // It waits there until the folder opens, and lands in the one inside.
  await drag(app, "users", "admins", 0.5)
  await expect(app.row("deep")).toBeVisible()
  const deep = (await app.row("deep").boundingBox())!
  await page.mouse.move(deep.x + 60, deep.y + deep.height / 2)
  await expect(page.locator("li.drop-in > .row")).toHaveText("deep")
  await page.mouse.up()
  await expect(names(app)).toHaveText([
    "admins",
    "deep",
    "users",
    "List users",
    "Get admin",
    "Zoo",
    "Ping",
  ])
  // It stays open, on its tab.
  await expect(page.getByRole("main", { name: "users" })).toBeVisible()
  await expect(page.getByRole("combobox", { name: "Auth type" })).toBeVisible()
  await expect
    .poll(() => app.read(".noodle/ui-state.yml"))
    .toMatch(/lastRequest: admins\/deep\/users\//)

  // Not into itself, and to the root below the last row.
  await drag(app, "admins", "deep", 0.5)
  await expect(page.locator(".drag-label")).toBeVisible()
  await expect(page.locator("[class*=drop-]")).toHaveCount(0)
  await page.mouse.up()
  await app.row("users").hover()
  await page.mouse.down()
  const last = (await app.row("Ping").boundingBox())!
  await page.mouse.move(last.x + 60, last.y + 200, { steps: 5 })
  await expect(page.locator("li.drop-below > .row")).toHaveText("Zoo")
  await page.mouse.up()
  await expect(names(app)).toHaveText([
    "admins",
    "deep",
    "Get admin",
    "Zoo",
    "users",
    "List users",
    "Ping",
  ])
})

test("opens a folder with a longer name than the request over it", async ({
  app,
  page,
}) => {
  await app.write("ping-more/get.yml", request("Get more"))
  await page.reload()
  await drag(app, "Ping", "ping-more", 0.5)
  await expect(app.row("Get more")).toBeVisible()
  // It ends outside of the list, also before the next frame.
  const box = (await app.row("ping-more").boundingBox())!
  await page.evaluate((x) => {
    const send = (type: string) =>
      window.dispatchEvent(
        new PointerEvent(type, { clientX: x, clientY: 300, pointerId: 1 }),
      )
    send("pointermove")
    send("pointerup")
  }, box.x + 700)
  await expect(page.locator(".drag-label")).toBeHidden()
  await page.mouse.up()
  await expect(names(app)).toHaveText([
    "ping-more",
    "Get more",
    "users",
    "Ping",
  ])
})

test("keeps unsaved changes whose file is gone when a move wants its place", async ({
  app,
  page,
}) => {
  await app.write("ping.yml", request("Ping"))
  await app.write("users/ping.yml", request("Other"))
  await page.reload()
  await app.row("users").locator(".arrow").click()
  await app.open("Other")
  await app.fillUrl("$base_url/draft")
  await rm(join(app.dir, "users/ping.yml"))
  await app.row("Ping").focus()
  await page.keyboard.press("Alt+ArrowRight")
  await expect(
    page.getByText('"users/ping" still has unsaved changes there'),
  ).toBeVisible()
  expect(await app.read("ping.yml")).toContain("Ping")

  // Without changes, the moved one shows in its place.
  await app.open("Other")
  await app.fillUrl("$base_url/Other")
  await expect(app.unsaved("Other")).toBeHidden()
  await app.row("Ping").focus()
  await page.keyboard.press("Alt+ArrowRight")
  await expect(page.getByRole("main", { name: "Ping" })).toBeVisible()
  await expect(app.url()).toHaveText("$base_url/Ping")
})

/** Holds what the app sends to noodle with this method, until it is released. */
async function hold(page: App["page"], method: string) {
  const held: (() => void)[] = []
  let isHeld = false
  await page.routeWebSocket(/./, (socket) => {
    const server = socket.connectToServer()
    socket.onMessage((message) => {
      if (isHeld && String(message).includes(`\\"method\\":\\"${method}\\"`))
        held.push(() => server.send(message))
      else server.send(message)
    })
  })
  await page.reload()
  return {
    start: () => (isHeld = true),
    count: () => held.length,
    release: () => {
      isHeld = false
      for (const send of held.splice(0)) send()
    },
  }
}

test("follows what changes while a move waits", async ({ app, page }) => {
  await app.write("ping.yml", request("Ping"))
  await app.write("users/ping.yml", request("Other"))
  const moves = await hold(page, "move")
  await app.row("users").locator(".arrow").click()
  await app.open("Other")
  await rm(join(app.dir, "users/ping.yml"))
  moves.start()
  await app.row("Ping").focus()
  await page.keyboard.press("Alt+ArrowRight")
  await expect.poll(moves.count).toBe(1)
  // Nothing can be typed there, which the moved one would replace.
  await expect(app.url()).toHaveCount(0)
  await app.open("Ping")
  await app.request().getByRole("button", { name: /^Body/ }).click()
  moves.release()
  await expect(names(app)).toHaveText(["users", "List users", "Ping"])
  await expect(app.url()).toHaveText("$base_url/Ping")
  await expect
    .poll(() => app.read(".noodle/ui-state.yml"))
    .toMatch(/users\/ping:\n\s+request: body/)
})

test("keeps the response in a place where nothing can move", async ({
  app,
  page,
}) => {
  await app.write("users/ping.yml", request("Other"))
  await page.reload()
  await app.row("users").locator(".arrow").click()
  await app.open("Other")
  await app.button("Send").click()
  const status = app.response().getByRole("status")
  await expect(status).toContainText("200 OK")
  await app.row("Ping").focus()
  await page.keyboard.press("Alt+ArrowRight")
  await expect(page.getByText('"users/ping" already exists')).toBeVisible()
  await expect(app.url()).toHaveText("$base_url/Other")
  await expect(status).toContainText("200 OK")

  // It would have no place for its response.
  await app.fillUrl("$base_url/slow")
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("Other")).toBeHidden()
  await app.button("Send").click()
  await expect(app.button("Cancel")).toBeVisible()
  await app.row("Ping").focus()
  await page.keyboard.press("Alt+ArrowRight")
  await expect(page.getByText("Wait until the response is here")).toBeVisible()
  await app.button("Cancel").click()
  await expect(app.button("Send")).toBeVisible()
})

test("shows a request that moves before it was read", async ({ app, page }) => {
  const reads = await hold(page, "get")
  await expect(app.row("Ping")).toBeVisible()
  reads.start()
  await app.row("Ping").click()
  await expect.poll(reads.count).toBe(1)
  await page.keyboard.press("Alt+ArrowRight")
  await expect(names(app)).toHaveText(["users", "List users", "Ping"])
  await expect.poll(reads.count).toBe(2)
  reads.release()
  await expect(app.url()).toHaveText("$base_url/ping")
})

test("forgets the old place of a request that Edit moves", async ({
  app,
  page,
}) => {
  await app.write("ping.yml", `seq: 5\n${request("Ping")}`)
  await page.reload()
  await app.open("Ping")
  await app.request().locator(".kv").last().getByLabel("Name").fill("X-Draft")
  await page.keyboard.press("Meta+e")
  const form = app.dialog("Edit request")
  await app.choose("Folder", "users", form)
  await form.getByRole("button", { name: "Save" }).click()
  await expect(form).toBeHidden()
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("Ping")).toBeHidden()
  const file = await app.read("users/ping.yml")
  expect(file).toContain("X-Draft")
  expect(file).not.toContain("seq")
})

test("runs the same folder after it moved", async ({ app, page }) => {
  await app.write("admins/get.yml", request("Get admin"))
  await app.write("archive/users/get.yml", request("Get old"))
  await page.reload()
  await app.row("users").click({ button: "right" })
  await page.getByRole("menuitem", { name: "Run folder" }).click()
  const filter = page.getByLabel("Filter requests")
  await expect(filter).toHaveText("users/")
  await drag(app, "users", "admins", 0.5)
  await expect(page.locator("li.drop-in")).toHaveText(/admins/)
  await page.mouse.up()
  await expect(filter).toHaveText("admins/users/")
})

test("moves with the keyboard, and says why it cannot", async ({
  app,
  page,
}) => {
  await app.write("alpha.yml", request("Alpha"))
  await app.write("users/ping.yml", request("Other"))
  await page.reload()
  await app.open("Ping")
  await page.keyboard.press("Alt+ArrowUp")
  await expect(names(app)).toHaveText(["users", "Ping", "Alpha"])
  await expect(app.row("Ping")).toBeFocused()
  await page.keyboard.press("Alt+ArrowDown")
  await expect(names(app)).toHaveText(["users", "Alpha", "Ping"])

  await page.keyboard.press("Alt+ArrowRight")
  await expect(page.getByText('"users/ping" already exists')).toBeVisible()
  await expect(names(app)).toHaveText(["users", "Alpha", "Ping"])

  await app.open("Alpha")
  await page.keyboard.press("Alt+ArrowRight")
  await expect(names(app)).toHaveText([
    "users",
    "Alpha",
    "List users",
    "Other",
    "Ping",
  ])
  await expect(app.row("Alpha")).toBeFocused()
  await page.keyboard.press("Alt+ArrowLeft")
  await expect(names(app)).toHaveText([
    "users",
    "List users",
    "Other",
    "Alpha",
    "Ping",
  ])
})

test("creates in the root and opens all folders from the empty space", async ({
  app,
  page,
}) => {
  await app.write("users/admins/get.yml", request("Get admin"))
  await page.reload()
  await app.open("users")
  const openMenu = async () => {
    const last = (await app.row("Ping").boundingBox())!
    await page.mouse.click(last.x + 60, last.y + 200, { button: "right" })
  }
  const item = (name: string) =>
    page
      .getByRole("menu", { name: "Collection actions" })
      .getByRole("menuitem", { name })
  await openMenu()
  await item("Expand all folders").click()
  await expect(app.row("Get admin")).toBeVisible()
  await openMenu()
  await expect(item("Expand all folders")).toBeDisabled()
  await item("Collapse all folders").click()
  await expect(names(app)).toHaveText(["users", "Ping"])
  await expect
    .poll(() => app.read(".noodle/ui-state.yml"))
    .not.toContain("- users")

  // In the root, although a folder is open; the key starts in that folder.
  await openMenu()
  await item("New folder").click()
  await app.dialog("New folder").getByLabel("Name").fill("Teams")
  await page.keyboard.press("Enter")
  await expect(names(app)).toHaveText(["Teams", "users", "Ping"])
  // Its copy, which still fades out, would be a second one.
  await expect(app.dialog("New folder")).toHaveCount(0)
  await page.keyboard.press("Meta+Alt+n")
  await expect(
    app.dialog("New folder").getByRole("combobox", { name: "Folder" }),
  ).toHaveText("users")
  await page.keyboard.press("Escape")

  await page.keyboard.press("Meta+p")
  await page.keyboard.type("expand all")
  await page.keyboard.press("Enter")
  await expect(app.row("Get admin")).toBeVisible()
})

test("shows the last status of each request, when the settings ask for it", async ({
  app,
}) => {
  await app.open("Ping")
  await app.button("Send").click()
  await expect(app.response()).toContainText("200 OK")
  await expect(app.row("Ping").getByLabel(/^Last status/)).toHaveCount(0)
  await app.configure("gui_last_status: true")
  await expect(app.row("Ping").getByLabel("Last status 200")).toBeVisible()
  await app.row("users").click()
  await expect(app.row("List users")).toBeVisible()
  await expect(app.row("List users").getByLabel(/last/i)).toHaveCount(0)
  await app.open("Ping")
  await app.fillUrl("http://127.0.0.1:1")
  await app.button("Send").click()
  await expect(app.row("Ping").getByLabel("The last send failed")).toHaveText(
    "ERR",
  )
})

test("shows what changed since the last commit, when the settings ask for it", async ({
  app,
  page,
}) => {
  // The repository starts above the collection.
  await app.write("constructor.yml", request("Constructor"))
  const git = (...args: string[]) =>
    execFileSync("git", [
      ...["-C", dirname(app.dir), "-c", "user.name=Test"],
      ...["-c", "user.email=test@example.com", "-c", "commit.gpgsign=false"],
      ...["-c", "core.hooksPath=/dev/null", ...args],
    ])
  git("init", "-q")
  git("add", ".")
  git("commit", "-qm", "first")
  await app.write("added.yml", request("Added"))
  await app.configure("gui_git_changes: true")
  await expect(
    app.row("Added").getByLabel("Not in the last commit"),
  ).toHaveText("A")
  const changed = app.row("Ping").getByLabel("Changed since the last commit")
  await expect(changed).toHaveCount(0)
  // Its file name is also a part of every object.
  await expect(
    app.row("Constructor").getByLabel("Changed since the last commit"),
  ).toHaveCount(0)

  await app.open("Ping")
  await app.fillUrl("$base_url/pong")
  await page.keyboard.press("Meta+s")
  await changed.click()
  const view = app.request()
  await expect(view).toContainText("Changes since the last commit")
  await expect(view.locator(".minus")).toContainText("$base_url/ping")
  await expect(view.locator(".plus").first()).toContainText("$base_url/pong")
  await page.keyboard.press("Escape")
  await expect(view).not.toContainText("Changes since the last commit")

  await page.keyboard.press("Meta+p")
  await page.keyboard.type("show changes")
  await page.keyboard.press("Enter")
  await expect(view).toContainText("Changes since the last commit")
  // A commit in a terminal, which the window sees when it gets the focus.
  git("commit", "-qam", "second")
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await expect(changed).toHaveCount(0)
})
