import { stat, unlink } from "node:fs/promises"
import { join } from "node:path"
import { expect, test } from "./app"

test("edits and saves a request with the mouse", async ({ app, page }) => {
  await app.open("Ping")
  await expect(app.url()).toHaveText("$base_url/ping")
  await app.fillUrl("$base_url/pong?page=2")
  await app.choose("Method", "POST", page.getByRole("main"))
  await expect(app.unsaved("Ping")).toBeVisible()
  const save = page
    .getByRole("contentinfo")
    .getByRole("button", { name: "save" })
  await save.click()
  await expect(page.getByRole("status")).toContainText(["Saved Ping"])
  await expect(app.unsaved("Ping")).toBeHidden()
  await expect(save).toBeHidden()

  const file = await app.read("ping.yml")
  expect(file).toContain("method: POST")
  expect(file).toContain("url: $base_url/pong\n")
  expect(file).toContain("page")
  // What was not edited survives.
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
  await app.fillUrl("$base_url/draft")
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
    await app.fillUrl("$base_url/mine")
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
  await form.getByRole("textbox", { name: "URL" }).fill("$base_url/orders/:id")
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
  await app.request().getByRole("button", { name: "More" }).click()
  await page.getByRole("menuitem", { name: "Tests" }).click()
  const tests = app.request().getByRole("button", { name: "Tests" })
  await expect(tests).toHaveAttribute("aria-pressed", "true")
  await page.keyboard.press("Meta+e")
  const form = app.dialog("Edit request")
  await form.getByLabel("Name").fill("Health")
  await form.getByRole("button", { name: "Save" }).click()
  await expect(form).toBeHidden()
  await expect(app.row("Ping")).toBeHidden()
  await expect(app.unsaved("Health")).toBeVisible()
  // Its opened tab too, although it is empty.
  await expect(tests).toHaveAttribute("aria-pressed", "true")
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
  await app.fillUrl("$base_url/a")
  await app.open("Ping")
  await app.fillUrl("$base_url/b")

  await app.row("Ping").click({ button: "right" })
  await page.getByRole("menuitem", { name: "Discard changes" }).click()
  await page.getByRole("button", { name: "Discard" }).click()
  await expect(app.url()).toHaveText("$base_url/ping")
  await expect(app.unsaved("List users")).toBeVisible()

  await app.fillUrl("$base_url/c")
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
  await app.fillUrl("$base_url/draft")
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

test("explains the completions of a script and of a body", async ({
  app,
  page,
}) => {
  const long = `https://example.com/${"path/".repeat(12)}`
  await app.write(
    ".environments/local.env",
    `base_url=${app.api}\nadmin_email=ada@shop.test\nlong_email=${long}\n`,
  )
  await page.reload()
  await app.open("Ping")
  const request = app.request()
  const list = page.locator(".completions")
  const chosen = list.getByRole("option", { selected: true })
  const explanation = list.locator(".cm-completionInfo")

  await request.getByRole("button", { name: "More" }).click()
  await page.getByRole("menuitem", { name: "Tests" }).click()
  await request.getByRole("textbox", { name: "Tests" }).click()
  await page.keyboard.type("expect(1).toBeN")
  await expect(chosen).toHaveText("toBeNull")
  await expect(explanation).toHaveText(
    "toBeNull()Passes when the value is null.",
  )
  await page.keyboard.press("Tab")
  await expect(list).toBeHidden()

  await request.getByRole("button", { name: "Body" }).click()
  await app.choose("Body type", "JSON", request)
  await request.locator(".cm-content").click()
  await page.keyboard.type("$email")
  await expect(chosen).toHaveText("$random.email")
  await expect(list.locator("completion-section")).toHaveText([
    "Generated",
    "Environment",
  ])
  await expect(explanation).toContainText("Generate email test data.")
  await expect(explanation).toContainText("maya.cole@example.com")
  // The details are beside the list, inside the same box.
  const [rows, beside, box] = await Promise.all(
    [list.getByRole("listbox"), explanation, list].map(
      async (part) => (await part.boundingBox())!,
    ),
  )
  expect(beside!.x).toBeGreaterThanOrEqual(rows!.x + rows!.width - 1)
  expect(beside!.x + beside!.width).toBeLessThanOrEqual(box!.x + box!.width)
  await page.keyboard.press("ArrowUp")
  await expect(chosen).toContainText("$long_email")
  await expect(explanation).toHaveText(`$long_email${long}`)
  await page.getByRole("option", { name: "admin_email" }).click()
  await expect(request.locator(".cm-content")).toContainText("$admin_email")

  // The list stays in view for a last line at the bottom of the editor.
  await page.keyboard.type("\n".repeat(30) + "$time.")
  await expect(chosen).toContainText("$time.add")
  await page.keyboard.press("ArrowDown")
  await expect(explanation).toContainText("difference")
  await expect(chosen).toBeInViewport()
})

test("completes what was typed while an answer without names came", async ({
  app,
  page,
}) => {
  let asked: number | undefined
  let release: (() => void) | undefined
  await page.routeWebSocket(/./, (socket) => {
    const server = socket.connectToServer()
    socket.onMessage((message) => {
      const { event, data } = JSON.parse(String(message))
      const { id, method, params } =
        event === "noodle:send" ? JSON.parse(data) : {}
      if (method === "scriptCompletions" && params.source === "let a;")
        asked = id
      server.send(message)
    })
    server.onMessage((message) => {
      const { event, data } = JSON.parse(String(message))
      if (event === "noodle:message" && JSON.parse(data).id === asked)
        release = () => socket.send(message)
      else socket.send(message)
    })
  })
  await page.reload()
  await app.open("Ping")
  await app.request().getByRole("button", { name: "More" }).click()
  await page.getByRole("menuitem", { name: "Tests" }).click()
  await app.request().getByRole("textbox", { name: "Tests" }).click()
  await page.keyboard.type("let a;")
  await expect.poll(() => release).toBeDefined()
  await page.keyboard.type(" noodle.ti")
  await expect(app.request()).toContainText("let a; noodle.ti")
  release!()
  await expect(
    page.locator(".completions").getByRole("option", { selected: true }),
  ).toHaveText("time")
})

test("explains the parameters of a function", async ({ app, page }) => {
  await app.open("Ping")
  const request = app.request()
  const list = page.locator(".completions")
  const call = page.getByRole("tooltip")
  const active = call.locator(".active")

  await request.getByRole("button", { name: "Body" }).click()
  await app.choose("Body type", "JSON", request)
  await request.locator(".cm-content").click()
  await page.keyboard.type("$random.price")
  await page.keyboard.press("Control+Space")
  await expect(list.locator("dt")).toHaveText([
    "min",
    "max",
    "fractionDigits",
    "Example",
  ])
  await expect(list).toContainText("Default 1000.")
  await page.keyboard.press("Escape")
  await page.keyboard.type("(")
  await expect(call).toContainText("$random.price(options?)")
  await page.keyboard.type(")")
  await expect(call).toBeHidden()

  await request.getByRole("button", { name: "More" }).click()
  await page.getByRole("menuitem", { name: "Pre Script" }).click()
  await request.getByRole("textbox", { name: "Pre Script" }).click()
  // Fewer letters bring back the names that the longer text left out.
  const names = page.locator(".completions li")
  await page.keyboard.type("noodle.rand", { delay: 20 })
  await expect(names).toHaveText(["random"])
  await page.keyboard.press("Backspace")
  await page.keyboard.press("Backspace")
  await page.keyboard.press("Backspace")
  await expect(names.filter({ hasText: "request" })).not.toHaveCount(0)
  for (let at = 0; at < 8; at++) await page.keyboard.press("Backspace")
  await page.keyboard.type("noodle.time.form")
  await expect(list.locator("dt")).toHaveText(["value", "pattern", "timeZone"])
  await page.keyboard.press("Tab")
  await page.keyboard.type("(")
  await expect(active).toHaveText("value")
  await page.keyboard.type("0, ")
  await expect(active).toHaveText("pattern")
  await expect(call).toContainText("YYYY")
  // Nothing is typed yet, so Enter must not insert a name.
  await expect(list).toBeHidden()
  await expect(call).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(call).toBeHidden()
  await expect(
    request.getByRole("textbox", { name: "Pre Script" }),
  ).toBeFocused()
  // It stays closed for this call, and comes back for the next one.
  await page.keyboard.type('"YYYY"')
  await expect(call).toBeHidden()
  await page.keyboard.type("); noodle.env.get(")
  await expect(active).toHaveText("name")
  await page.getByRole("textbox", { name: "URL" }).click()
  await expect(call).toBeHidden()
})

test("keeps the editor and the completions in place", async ({ app, page }) => {
  await app.open("Ping")
  const request = app.request()
  await request.getByRole("button", { name: "More" }).click()
  await page.getByRole("menuitem", { name: "Pre Script" }).click()
  const editor = request.locator(".editor")
  const size = await editor.boundingBox()
  await request.getByRole("textbox", { name: "Pre Script" }).click()
  await page.keyboard.type("nope()")
  await expect(request.getByRole("status")).toContainText("nope")
  expect(await editor.boundingBox()).toEqual(size)

  await page.keyboard.type("; JSON.", { delay: 40 })
  const details = page.locator(".cm-completionInfo")
  await expect(details).toContainText("parse(text, reviver?)")
  // What each frame shows while the selection moves.
  await page.evaluate(() => {
    const seen = new Set<string>()
    const look = () => {
      const box = document.querySelector<HTMLElement>(".completions")!
      const text = box.querySelector(".cm-completionInfo")?.textContent
      seen.add(`${box.offsetWidth}x${box.offsetHeight} ${!!text}`)
      requestAnimationFrame(look)
    }
    look()
    Object.assign(window, { seen })
  })
  for (const name of ["stringify", "parse", "stringify"]) {
    await page.keyboard.press("ArrowDown")
    await expect(details).toContainText(`${name}(`)
  }
  const seen = await page.evaluate(() => [
    ...(window as unknown as { seen: Set<string> }).seen,
  ])
  expect(seen).toEqual([expect.stringMatching(/ true$/)])
})

test("completes a variable in a hidden auth field", async ({ app, page }) => {
  await app.open("Ping")
  const request = app.request()
  await request.getByRole("button", { name: /^Auth/ }).click()
  await app.choose("Auth type", "Bearer Token", request)
  const token = request.getByRole("textbox", { name: "Token" })
  await token.click()
  await page.keyboard.type("abc$ba")
  await page.getByRole("option", { name: "base_url" }).click()
  await expect(token).toHaveText("abc$base_url")
  // The secret text shows as dots, and the variable by its name.
  const security = (element: Element) =>
    getComputedStyle(element).getPropertyValue("-webkit-text-security")
  expect(await token.evaluate(security)).toBe("disc")
  const variable = token.locator(".part-variable")
  expect(await variable.evaluate(security)).toBe("none")
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("Ping")).toBeHidden()
  expect(await app.read("ping.yml")).toContain("token: abc$base_url")
})

test("focuses a text with a click on its label", async ({ app, page }) => {
  await app.open("Ping")
  const request = app.request()
  await request.getByRole("button", { name: /^Auth/ }).click()
  await app.choose("Auth type", "OAuth 2.0", request)
  await request.getByText("Client ID", { exact: false }).first().click()
  await expect(
    request.getByRole("textbox", { name: "Client ID" }),
  ).toBeFocused()

  await request.getByRole("button", { name: "Body" }).click()
  await app.choose("Body type", "Binary", request)
  await request.getByText("File", { exact: true }).click()
  const file = request.getByRole("textbox", { name: "File" })
  await expect(file).toBeFocused()
  await page.keyboard.type("@/a.bin")
  await expect(file).toHaveAccessibleDescription(/home folder/)
})

test("completes and chooses the path of a file", async ({ app, page }) => {
  await app.write("upload.bin", "data")
  await app.write("scripts/team.js", "noodle.run.set('a', 1)")
  await app.open("Ping")
  const request = app.request()
  const path = request.getByRole("textbox", { name: "File" })
  const button = request.getByRole("button", { name: "Choose a file" })
  const list = page.locator(".completions")
  // The browser asks for a text in place of the dialog of the system.
  const choose = (file: string | null) =>
    page.once("dialog", (dialog) =>
      file === null ? dialog.dismiss() : dialog.accept(file),
    )

  await request.getByRole("button", { name: "Body" }).click()
  await app.choose("Body type", "Binary", request)
  await path.click()
  await page.keyboard.press("Control+Space")
  await expect(list.locator('[data-kind="directory"]').first()).toBeVisible()
  await page.keyboard.press("Escape")
  // An absolute path, and a name without a folder.
  await page.keyboard.type(`${app.dir}/upl`)
  await expect(list.locator('li:has([data-kind="file"])')).toHaveText(
    "upload.bin",
  )
  // Also in view when the path is longer than its field.
  await expect(list).toBeInViewport()
  await page.keyboard.press("Tab")
  await expect(path).toHaveText(`${app.dir}/upload.bin`)
  await path.fill("")
  await page.keyboard.type("test-")
  await list.getByRole("option").first().click()
  await expect(path).toHaveText(/^@\/test-.+\/$/)
  await page.keyboard.press("Escape")

  // With the keyboard, and then with the mouse.
  choose(`${app.dir}/upload.bin`)
  await page.keyboard.press("Tab")
  await expect(button).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(path).toHaveText(/^@\/test-.+\/shop\/upload\.bin$/)
  choose(null)
  await button.click()
  await expect(path).toHaveText(/upload\.bin$/)

  await app.choose("Body type", "Multipart Form", request)
  await request.getByRole("textbox", { name: "Name" }).first().fill("photo")
  await request.getByRole("combobox", { name: "Type" }).first().click()
  await page.getByRole("option", { name: "File", exact: true }).click()
  choose("/other/photo.png")
  await button.click()
  await expect(
    request.getByRole("textbox", { name: "Value" }).first(),
  ).toHaveText("/other/photo.png")

  await request.getByRole("button", { name: "More" }).click()
  await page.getByRole("menuitem", { name: "Pre Script" }).click()
  await app.choose("Script source", "External file", request)
  choose(`${app.dir}/../blog/settings.yml`)
  await button.click()
  await expect(request.getByRole("status")).toContainText(
    "Choose a .js file in the folder of the collection.",
  )
  choose(`${app.dir}/scripts/team.js`)
  await button.click()
  await expect(path).toHaveText("./scripts/team.js")
  await expect(request.getByRole("status")).toBeHidden()
})

test("keeps the lines of a private key", async ({ app, page }) => {
  await app.write(
    "signed.yml",
    "name: Signed\nmethod: GET\nurl: $base_url\nauth:\n  type: oauth1\n  signature_method: RSA-SHA256\n",
  )
  await page.reload()
  await app.open("Signed")
  await app.request().getByRole("button", { name: /^Auth/ }).click()
  await app.request().getByRole("textbox", { name: "Private Key" }).click()
  await page.keyboard.type("one")
  await page.keyboard.press("Enter")
  await page.keyboard.type("two")
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("Signed")).toBeHidden()
  expect(await app.read("signed.yml")).toMatch(/one\n\s*two|one\\ntwo/)

  // Or from a file.
  await app.request().getByRole("radio", { name: "file" }).click()
  page.once("dialog", (dialog) => dialog.accept("/keys/private.pem"))
  await app.request().getByRole("button", { name: "Choose a file" }).click()
  await expect(
    app.request().getByRole("textbox", { name: "Private Key" }),
  ).toHaveText("/keys/private.pem")
})

test("edits the extra parameters of OAuth 2.0", async ({ app, page }) => {
  await app.open("Ping")
  const request = app.request()
  await request.getByRole("button", { name: /^Auth/ }).click()
  await app.choose("Auth type", "OAuth 2.0", request)
  const row = request
    .getByRole("region", { name: "Token Body Parameters" })
    .locator(".kv")
  await row.last().getByLabel("Name").click()
  await page.keyboard.type("resource")
  await page.keyboard.press("Tab")
  await page.keyboard.type("$base_url")
  await expect(row.first().getByLabel("Value")).toHaveText("$base_url")
  // The same name in another place stays apart.
  const query = request
    .getByRole("region", { name: "Token Query Parameters" })
    .locator(".kv")
  await query.last().getByLabel("Name").fill("resource")
  await query.first().getByLabel("Value").fill("a b&c")
  await row.first().getByRole("checkbox").uncheck()
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("Ping")).toBeHidden()
  const file = await app.read("ping.yml")
  expect(file).toContain("value: $base_url")
  expect(file).toContain("value: a b&c")
  expect(file).toContain("enabled: false")
  await expect(row).toHaveCount(2)
  await expect(query).toHaveCount(2)
})

test("shows unsaved changes on a closed folder", async ({ app }) => {
  await app.row("users").click()
  await app.open("List users")
  await app.fillUrl("$base_url/draft")
  await expect(app.unsaved("List users")).toBeVisible()
  await expect(app.unsaved("users")).toBeHidden()
  await app.row("users").locator(".arrow").click()
  await expect(app.unsaved("users")).toBeVisible()
})

test("shows what the parts of a URL stand for", async ({ app, page }) => {
  await app.write(
    "user.yml",
    "name: User\nmethod: GET\nurl: $base_url/users/:id\npath_params:\n  - name: id\n    value: '42'\n",
  )
  await page.reload()
  await app.open("User")
  const value = page.locator(".value")
  await app.url().locator(".part-variable").hover()
  await expect(value).toHaveText(app.api)
  await app.url().locator(".part-path").hover()
  await expect(value).toHaveText("42")
  // It can cover the tabs, so it must not take their clicks.
  const box = (await value.boundingBox())!
  const under = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x!, y!)?.className,
    [box.x + box.width / 2, box.y + box.height / 2],
  )
  expect(under).not.toContain("value")
  await page.mouse.move(5, 5)
  await expect(value).toBeHidden()

  // The keyboard asks for the list, which shows it too.
  await app.url().click()
  await page.keyboard.press("Home")
  for (let at = 0; at < "$base_url".length; at++)
    await page.keyboard.press("ArrowRight")
  await page.keyboard.press("Control+Space")
  await expect(value).toHaveText(app.api)
})

test("edits the settings with the mouse and the keyboard", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  const field = (name: string) =>
    app.request().getByLabel(name, { exact: true })
  await app.request().getByRole("button", { name: "Settings" }).click()
  await expect(field("Timeout")).toHaveValue("")
  await expect(field("Timeout")).toHaveAttribute("placeholder", "No limit")
  // Beside the number too.
  const timeout = app.request().locator('[data-field="timeout"] .number')
  const box = (await timeout.boundingBox())!
  await page.mouse.click(box.x + box.width - 10, box.y + box.height / 2)
  await page.keyboard.type("2500")
  await expect(timeout).toContainText("ms")
  await page.keyboard.press("Escape")
  await expect(field("Timeout")).toHaveValue("")
  await page.keyboard.press("Enter")
  await page.keyboard.type("300")
  await page.keyboard.press("Enter")

  // The limit only counts when redirects are followed.
  await field("Max redirects").fill("2")
  await field("Follow redirects").click()
  await expect(field("Max redirects")).toBeHidden()
  await field("Follow redirects").click()
  await expect(field("Max redirects")).toHaveValue("2")

  await page.keyboard.press("Meta+s")
  await expect(page.getByRole("status")).toContainText(["Saved Ping"])
  const file = await app.read("ping.yml")
  expect(file).toContain("timeout: 300")
  expect(file).toContain("maxRedirects: 2")
})

test("adds a body and formats it", async ({ app, page }) => {
  await app.write(
    "ping.yml",
    "name: Ping\nmethod: GET\nurl: $base_url/ping\nbody_type: none\n",
  )
  await app.open("Ping")
  await app.request().getByRole("button", { name: "Body" }).click()
  await app.choose("Body type", "JSON")
  await expect(app.request().getByLabel("Body type")).toHaveText("JSON")
  // From the controls into the body.
  await page.keyboard.press("ArrowDown")
  const body = app.request().getByLabel("Request body")
  await expect(body).toBeFocused()
  await body.fill('{"a": ')
  await app.request().getByRole("button", { name: "Format" }).click()
  await expect(app.request().getByRole("status")).toContainText("Not formatted")
  await body.fill('{"a": 1}')
  await app.request().getByRole("button", { name: "Format" }).click()
  await expect(body.locator(".cm-line")).toHaveCount(3)
  // Ctrl+F finds requests while typing too, so the palette searches the body.
  await body.click()
  await page.keyboard.press("Meta+f")
  await expect(page.getByPlaceholder("Find request")).toBeFocused()
  await page.keyboard.press("Escape")
  await page.keyboard.press("Meta+p")
  await page.keyboard.type("search request")
  await page.keyboard.press("Enter")
  const search = app.request().locator(".cm-panel")
  await expect(search.locator("input").first()).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(search).toHaveCount(0)
  await expect(app.request().getByRole("status")).toHaveCount(0)
})

test("keeps the last field clear of the body controls", async ({
  app,
  page,
}) => {
  const fields = Array.from(
    { length: 20 },
    (_, index) => `  - name: field${index}\n    value: "${index}"\n`,
  )
  await app.write(
    "ping.yml",
    `name: Ping\nmethod: POST\nurl: $base_url/ping\nbody_type: urlencoded\nform_data:\n${fields.join("")}`,
  )
  await app.open("Ping")
  await app.request().getByRole("button", { name: "Body" }).click()
  const controls = app.request().locator(".toolbar")
  // Up from the first field, the controls come before the last one.
  await page.keyboard.press("ArrowUp")
  await expect(controls).toBeFocused()
  await page.keyboard.press("ArrowUp")
  const last = app.request().locator(".kv").last()
  await expect(last).toBeFocused()
  const row = (await last.boundingBox())!
  const box = (await controls.boundingBox())!
  expect(row.y + row.height).toBeLessThanOrEqual(box.y)
})

test("shows the tabs of checks and scripts only when they are in use", async ({
  app,
  page,
}) => {
  const tab = (name: string) =>
    app.request().getByRole("button", { name: new RegExp(`^${name}`) })
  const add = app.request().getByRole("button", { name: "More" })
  await app.open("Ping")
  await expect(tab("Assert")).toBeVisible()
  for (const name of ["Capture", "Pre Script", "Post Script", "Tests"])
    await expect(tab(name)).toBeHidden()

  await add.click()
  // The ones in view are there too, but have nothing to add.
  await expect(page.getByRole("menuitem", { name: "Assert" })).toBeDisabled()
  await page.getByRole("menuitem", { name: "Capture" }).click()
  await expect(tab("Capture")).toHaveAttribute("aria-pressed", "true")
  await expect(app.request().locator(".kv")).toBeFocused()

  // An opened tab stays in this session, also without content.
  await tab("Assert").click()
  await app.request().getByRole("button", { name: "Remove status" }).click()
  await expect(tab("Assert")).toHaveAttribute("aria-pressed", "true")
  await app.open("Ping")
  await expect(tab("Capture")).toBeVisible()
  await app.row("users").click()
  await app.open("List users")
  await expect(tab("Assert")).toBeHidden()
  await expect(tab("Capture")).toBeHidden()

  // With the keyboard: a letter for these two, and the menu for all.
  await page.keyboard.press("g")
  await page.keyboard.press("v")
  await expect(tab("Assert")).toHaveAttribute("aria-pressed", "true")
  await page.keyboard.press("g")
  await page.keyboard.press("o")
  await expect(add).toBeFocused()
  await page.keyboard.press("Enter")
  await page.keyboard.press("t")
  await page.keyboard.press("Enter")
  await expect(tab("Tests")).toHaveAttribute("aria-pressed", "true")
  await expect(app.request().locator(".toolbar")).toBeFocused()
  // The arrows reach the menu after the last tab.
  await page.keyboard.press("ArrowRight")
  await expect(tab("Settings")).toHaveAttribute("aria-pressed", "true")
  await page.keyboard.press("ArrowRight")
  await expect(add).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect(tab("Headers")).toHaveAttribute("aria-pressed", "true")

  // The next session only has the tabs with content.
  await page.reload()
  await app.open("List users")
  await expect(tab("Settings")).toBeVisible()
  await expect(tab("Tests")).toBeHidden()
})

test("edits assertions and captures and sees their results", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  await page.getByRole("button", { name: "Send" }).click()
  await expect(app.response().getByText("200")).toBeVisible()
  await page.keyboard.press("g")
  await page.keyboard.press("v")
  const row = app.request().locator(".kv")
  await expect(row.first()).toBeFocused()

  // The keyboard goes through the expression, the operator, and the value.
  await page.keyboard.press("End")
  await page.keyboard.press("Enter")
  await page.keyboard.type("body.")
  await page.getByRole("option", { name: "path" }).click()
  await page.keyboard.press("Tab")
  await expect(row.nth(1).getByRole("combobox")).toBeFocused()
  await page.keyboard.press("Enter")
  await page.getByRole("option", { name: "contains", exact: true }).click()
  await page.keyboard.press("Tab")
  await page.keyboard.type("/ping")
  await page.keyboard.press("Enter")

  // A problem shows below the row, once the text is done.
  await row.last().getByLabel("Response expression").fill("code")
  await expect(app.request().getByText(/^Invalid response/)).toBeHidden()
  await page.keyboard.press("Enter")
  await expect(app.request().getByText(/^Invalid response/)).toBeVisible()
  await row.nth(2).getByLabel("Response expression").fill("status")
  await app.choose("Operator", "exists", row.nth(2))
  await expect(row.nth(2).getByLabel("Expected value")).toHaveCount(0)

  await page.keyboard.press("g")
  await page.keyboard.press("c")
  await row.last().getByLabel("Variable").fill("verb")
  await row.first().getByLabel("Response expression").fill("body.method")
  await app.choose("Keep in", "Environment", row.first())
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("Ping")).toBeHidden()
  const file = await app.read("ping.yml")
  expect(file).toContain("operator: contains\n    value: /ping")
  expect(file).toContain("operator: exists")
  expect(file).toContain("persist: environment")

  await page.getByRole("button", { name: "Send" }).click()
  await app
    .response()
    .getByRole("button", { name: /^Results/ })
    .click()
  await expect(app.response().getByText("Captures")).toBeVisible()
  await expect
    .poll(() => app.read(".environments/local.env"))
    .toContain("verb=GET")
})

test("writes a script, and uses a file instead", async ({ app, page }) => {
  await app.write("scripts/team.js", "noodle.request.headers.set('X-A', 'b')\n")
  await app.open("Ping")
  const request = app.request()
  await request.getByRole("button", { name: "More" }).click()
  await page.getByRole("menuitem", { name: "Pre Script" }).click()
  const editor = request.getByRole("textbox", { name: "Pre Script" })
  await editor.click()
  await page.keyboard.type("noodle.nothing()")
  await expect(request.getByRole("status")).toContainText("Line 1")
  await editor.fill("")
  await page.keyboard.type("noodle.ru")
  await page.getByRole("option", { name: "run", exact: true }).click()
  await page.keyboard.type(".set('a',1)")
  await expect(request.getByRole("status")).toBeHidden()
  // What is typed while it formats stays: here, before noodle can answer.
  await editor.evaluate((element) => {
    const format = '[data-action="format"]'
    document.querySelector<HTMLElement>(format)!.click()
    ;(element as HTMLElement).focus()
    document.execCommand("insertText", false, " + nope")
  })
  await expect(request.getByRole("status")).toContainText("nope")
  await expect(editor).toHaveText("noodle.run.set('a',1) + nope")
  await editor.fill("noodle.run.set('a',1)")
  await expect(request.getByRole("status")).toBeHidden()
  // The cursor stays at its code.
  await page.keyboard.press("Home")
  for (let at = 0; at < 10; at++) await page.keyboard.press("ArrowRight")
  await page.keyboard.press("Meta+Alt+f")
  await expect(editor).toHaveText('noodle.run.set("a", 1);')
  await page.keyboard.type("1")
  await expect(editor).toHaveText('noodle.run1.set("a", 1);')
  await page.keyboard.press("Backspace")
  await page.keyboard.press("Escape")
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("Ping")).toBeHidden()
  expect(await app.read("ping.yml")).toContain('noodle.run.set("a", 1);')

  await app.choose("Script source", "External file", request)
  await page.getByRole("button", { name: "Cancel" }).click()
  await expect(editor).toHaveText('noodle.run.set("a", 1);')
  await app.choose("Script source", "External file", request)
  await page.keyboard.press("y")
  const path = request.getByRole("textbox", { name: "File" })
  await path.click()
  await page.keyboard.type("scri")
  await page.getByRole("option", { name: "scripts/" }).click()
  await page.getByRole("option", { name: "team.js" }).click()
  await page.keyboard.press("Meta+s")
  await expect(app.unsaved("Ping")).toBeHidden()
  expect(await app.read("ping.yml")).toContain('pre: "./scripts/team.js"')

  // The row goes back to the saved script, and not the other scripts.
  await path.fill("./scripts/other.js")
  await expect(request.getByRole("status")).toContainText("missing")
  await page.keyboard.press("Enter")
  await page.keyboard.press("Meta+d")
  await expect(path).toHaveText("./scripts/team.js")
})

test("shows the signs of the names in the URL only while it is edited", async ({
  app,
  page,
}) => {
  await app.write(
    "ping.yml",
    "name: Ping\nmethod: GET\nurl: $base_url/users/:id\n",
  )
  await app.open("Ping")
  const seen = (text: string) =>
    expect(app.url()).toHaveText(text, { useInnerText: true })
  await seen("base_url/users/id")
  // The signs come back before the letter under the mouse, which still gets the cursor.
  const id = (await app.url().locator(".part-path").boundingBox())!
  await page.mouse.click(id.x + id.width / 2, id.y + id.height / 2)
  await seen("$base_url/users/:id")
  await page.keyboard.type("_")
  await seen("$base_url/users/:i_d")
  await page.keyboard.press("Meta+s")
  await expect
    .poll(() => app.read("ping.yml"))
    .toContain("url: $base_url/users/:i_d")
  await app.row("Ping").focus()
  await seen("base_url/users/i_d")
})

test("keeps what is typed before the last change is on the screen", async ({
  app,
}) => {
  await app.write(
    "ping.yml",
    "name: Ping\nmethod: POST\nurl: $base_url/ping\nbody_type: json\nbody: '1'\n",
  )
  await app.open("Ping")
  await app.request().getByRole("button", { name: "Body" }).click()
  const body = app.request().getByLabel("Request body")
  await body.click()
  await body.evaluate(() => {
    const type = (text: string) =>
      document.execCommand("insertText", false, text)
    // The button to save comes with the first change, at the moment when the
    // editor does not have that change back yet.
    const footer = document.querySelector(".statusbar")!
    const observer = new MutationObserver(() => {
      if (!footer.querySelector(".main")) return
      observer.disconnect()
      type("3")
    })
    observer.observe(footer, { childList: true, subtree: true })
    getSelection()!.selectAllChildren(
      document.activeElement!.querySelector(".cm-line")!,
    )
    getSelection()!.collapseToEnd()
    type("2")
  })
  await expect(app.unsaved("Ping")).toBeVisible()
  await expect(body).toHaveText("123")
})

test("shows the Path tab only for a URL with a path parameter", async ({
  app,
}) => {
  await app.open("Ping")
  const path = app.request().getByRole("button", { name: /^Path/ })
  await expect(
    app.request().getByRole("button", { name: "Auth" }),
  ).toBeVisible()
  await expect(path).toBeHidden()
  await app.fillUrl("$base_url/:id")
  await path.click()
  // It does not close under the user.
  await app.fillUrl("$base_url/ping")
  await expect(path).toHaveAttribute("aria-pressed", "true")
  await app.request().getByRole("button", { name: "Headers" }).click()
  await expect(path).toBeHidden()
})

test("finds the requests that were used last first", async ({ app, page }) => {
  await app.row("users").click()
  await app.open("List users")
  await app.button("Send").click()
  await expect(app.response()).toContainText("200 OK")
  await app.open("Ping")
  const list = app.dialog("Find request")
  await page.keyboard.press("Meta+f")
  await expect(list).toContainText("Recent")
  const options = list.getByRole("option")
  await expect(options.first()).toContainText("List users")
  await expect(options.first()).toHaveAttribute("aria-selected", "true")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("main", { name: "List users" })).toBeVisible()
  // A search has one list.
  await page.keyboard.press("Meta+f")
  await page.keyboard.type("ping")
  await expect(options.first()).toContainText("Ping")
  await expect(list).not.toContainText("Recent")
})
