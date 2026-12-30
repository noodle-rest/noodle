import { expect, test, type App } from "./app"

const PING =
  "# mine\nname: Ping\nmethod: GET\nurl: $base_url/ping\ntests: |-\n  const $x = 1\n"

const editor = (app: App) => app.page.getByRole("textbox", { name: "YAML" })
const more = (app: App) =>
  app.page.getByRole("main").getByRole("button", { name: "More" })
/** With the menu of the tabs, or the button that takes its place. */
async function toggle(app: App, name: "Edit YAML" | "Close YAML") {
  if (name === "Close YAML") return app.button(name).click()
  await more(app).click()
  await app.page.getByRole("menuitem", { name }).click()
}
/** Replaces all of the YAML. */
async function write(app: App, text: string) {
  await editor(app).click()
  await app.page.keyboard.press("Meta+a")
  await app.page.keyboard.insertText(text)
}
const completions = (app: App) =>
  app.page.locator(".cm-tooltip-autocomplete li .cm-completionLabel")

test("edits the YAML of a request and keeps its comments", async ({ app }) => {
  await app.write("ping.yml", PING)
  await app.open("Ping")
  await toggle(app, "Edit YAML")
  await expect(editor(app)).toBeFocused()
  await expect(more(app)).toBeHidden()
  await expect(app.request().getByText("ping.yml")).toBeVisible()
  await expect(editor(app)).toContainText("# mine")
  await expect(app.unsaved("Ping")).toBeHidden()
  // The "$" of a script is not a variable.
  await expect(app.request().locator(".part-variable")).toHaveText([
    "$base_url",
  ])

  const typed = PING.replace("GET", "POST").replace("# mine", "# still mine")
  await write(app, typed)
  await expect(app.unsaved("Ping")).toBeVisible()
  await expect(app.page.getByRole("combobox", { name: "Method" })).toHaveText(
    "POST",
  )
  await app.button("Send").click()
  await expect(app.response()).toContainText('"POST"')

  // Also with the form open again.
  await toggle(app, "Close YAML")
  await expect(app.button("Headers").first()).toBeVisible()
  await app.page.keyboard.press("Meta+s")
  await expect(app.unsaved("Ping")).toBeHidden()
  expect(await app.read("ping.yml")).toBe(typed)
})

test("shows the unsaved changes of the form, and those of the URL bar", async ({
  app,
}) => {
  await app.open("Ping")
  await app.fillUrl("$base_url/other")
  await app.page.keyboard.press("Meta+Alt+e")
  await expect(editor(app)).toBeFocused()
  await expect(editor(app)).toContainText("$base_url/other")
  await app.choose("Method", "PUT")
  await expect(editor(app)).toContainText("method: PUT")
})

test("does not save, send, or lose YAML with a problem", async ({ app }) => {
  await app.write("ping.yml", PING)
  await app.open("Ping")
  await toggle(app, "Edit YAML")
  await write(app, PING.replace("GET", "GOT"))
  const problem = app.request().getByRole("status")
  await expect(problem).toContainText('Line 3: invalid method "GOT"')
  await expect(app.button("Generate code")).toBeDisabled()
  await app.page.keyboard.press("Meta+k")
  await expect(app.page.getByRole("dialog")).toHaveCount(0)
  await app.page.keyboard.press("Meta+s")
  await expect(app.page.getByText("Fix the YAML first.")).toBeVisible()
  expect(await app.read("ping.yml")).toBe(PING)
  await app.button("Send").click()
  await expect(app.response()).not.toContainText('"GET"')

  // Another request does not take it away.
  await app.row("users").locator(".arrow").click()
  await app.open("List users")
  await expect(editor(app)).toBeHidden()
  await app.open("Ping")
  await expect(editor(app)).toContainText("GOT")

  await toggle(app, "Close YAML")
  const dialog = app.dialog("Leave the YAML with a problem?")
  await dialog.getByRole("button", { name: "Cancel" }).click()
  // Its copy fades out.
  await expect(dialog).toHaveCount(0)
  await expect(editor(app)).toContainText("GOT")
  await editor(app).click()
  await app.page.keyboard.press("Escape")
  await dialog.getByRole("button", { name: "Discard" }).click()
  await expect(editor(app)).toBeHidden()
  await expect(app.unsaved("Ping")).toBeHidden()
})

test("completes fields, values, variables, and expressions", async ({
  app,
}) => {
  await app.open("Ping")
  await toggle(app, "Edit YAML")
  await write(app, "name: Ping\nurl: ")
  const { keyboard } = app.page
  await keyboard.type("$bas")
  await expect(completions(app)).toHaveText(["$base_url"])
  await keyboard.press("Enter")
  await keyboard.type("/ping")
  await keyboard.press("Enter")
  await keyboard.type("meth")
  await expect(completions(app).first()).toHaveText("method")
  await expect(app.page.locator(".cm-completionInfo")).toContainText(
    "The HTTP method.",
  )
  await keyboard.press("Enter")
  await expect(completions(app).first()).toHaveText("GET")
  await keyboard.press("Enter")
  await keyboard.press("Enter")
  await keyboard.type("aut")
  await expect(completions(app).first()).toHaveText("auth")
  await keyboard.press("Enter")
  await expect(completions(app)).toHaveText(["type"])
  await keyboard.press("Enter")
  await keyboard.type("bas")
  await expect(completions(app)).toHaveText(["basic"])
  await keyboard.press("Enter")
  await keyboard.press("Enter")
  await keyboard.type("us")
  await expect(completions(app)).toHaveText(["user"])
  await keyboard.press("Enter")
  await keyboard.type("me")
  await keyboard.press("Enter")
  await keyboard.type("pa")
  await keyboard.press("Enter")
  await keyboard.type("secret")
  await expect(app.request().getByRole("status")).toBeHidden()
  await keyboard.press("Enter")
  await keyboard.press("Backspace")
  await keyboard.type("asse")
  await expect(completions(app)).toHaveText(["assert"])
  await keyboard.press("Enter")
  await expect(completions(app).first()).toHaveText("expression")
  await keyboard.press("Enter")
  await keyboard.type("sta")
  await expect(completions(app)).toHaveText(["status"])
  await keyboard.press("Enter")
  await keyboard.press("Enter")
  await keyboard.type("op")
  await keyboard.press("Enter")
  await keyboard.type("isN")
  await expect(completions(app).first()).toHaveText("isNumber")
  await keyboard.press("Enter")
  await expect(app.request().getByRole("status")).toBeHidden()
  await keyboard.press("Meta+s")
  await expect(app.unsaved("Ping")).toBeHidden()
  expect(await app.read("ping.yml")).toBe(
    "name: Ping\nurl: $base_url/ping\nmethod: GET\nauth:\n  type: basic\n  user: me\n  pass: secret\nassert:\n  - expression: status\n    operator: isNumber",
  )
})

test("formats the YAML, but not with a problem in it", async ({ app }) => {
  await app.write("ping.yml", PING)
  await app.open("Ping")
  await toggle(app, "Edit YAML")
  const format = app.request().getByRole("button", { name: "Format" })
  await write(app, PING.replace("name: Ping", "name:    'Ping'   # it"))
  await format.click()
  await expect(editor(app)).toContainText('name: "Ping" # it')
  await expect(editor(app)).toContainText("# mine")

  await write(app, "name:   Ping\nmethod: [")
  await app.page.keyboard.press("Meta+Alt+f")
  await expect(app.request().getByRole("status")).toContainText(
    "Not formatted. Line",
  )
  await expect(editor(app)).toContainText("name:   Ping")
})

test("completes a boolean and an expression up to the end of the value", async ({
  app,
}) => {
  await app.open("Ping")
  await toggle(app, "Edit YAML")
  const { keyboard } = app.page
  await write(app, 'name: Ping\nmethod: GET\nurl: a\nfollowRedirects: " "')
  await keyboard.press("ArrowLeft")
  await keyboard.press("ArrowLeft")
  await keyboard.type("fa")
  await expect(completions(app)).toHaveText(["false"])
  await keyboard.press("Enter")
  await expect(editor(app)).toContainText("followRedirects: false")
  await expect(editor(app)).not.toContainText('"')

  const rest = ", enabled: true }"
  await write(
    app,
    `name: Ping\nmethod: GET\nurl: a\ncapture:\n  a: { value: ${rest}`,
  )
  for (let left = rest.length; left; left--) await keyboard.press("ArrowLeft")
  await keyboard.type("sta")
  await expect(completions(app)).toHaveText(["status"])
  await keyboard.press("Enter")
  await expect(editor(app)).toContainText("a: { value: status, enabled: true }")
  await expect(app.request().getByRole("status")).toBeHidden()
})

test("formats a file with the line ends of Windows", async ({ app }) => {
  await app.write(
    "ping.yml",
    PING.replace(": Ping", ":   Ping").replaceAll("\n", "\r\n"),
  )
  await app.open("Ping")
  await toggle(app, "Edit YAML")
  await app.request().getByRole("button", { name: "Format" }).click()
  await expect(app.unsaved("Ping")).toBeVisible()
  await app.page.keyboard.press("Meta+s")
  await expect(app.unsaved("Ping")).toBeHidden()
  expect(await app.read("ping.yml")).toBe(PING)
})

test("quotes a path that would end at its #", async ({ app }) => {
  await app.write("my #1 files/report #2.pdf", "")
  await app.open("Ping")
  await toggle(app, "Edit YAML")
  await write(
    app,
    "name: Ping\nmethod: POST\nurl: a\nbody_type: binary\nfile_path: ",
  )
  await app.page.keyboard.type(`${app.dir}/my`)
  await expect(completions(app)).toHaveText(["my #1 files/"])
  await app.page.keyboard.press("Enter")
  await expect(completions(app)).toHaveText(["report #2.pdf"])
  await app.page.keyboard.press("Enter")
  await expect(editor(app)).toContainText(
    `file_path: "${app.dir}/my #1 files/report #2.pdf"`,
  )
  // In a folder of the home folder, the path goes on before the quote.
  await write(
    app,
    "name: Ping\nmethod: POST\nurl: a\nbody_type: binary\nfile_path: ",
  )
  await app.page.keyboard.type("@/test-")
  await completions(app).first().click()
  await expect(editor(app)).toContainText(/file_path: "@\/test-.+\/"/)
  await app.page.keyboard.type("sho")
  await expect(completions(app)).toHaveText(["shop/"])
  await expect(app.request().getByRole("status")).toBeHidden()
})

test("completes the path of a script", async ({ app }) => {
  await app.write("scripts/login.js", "")
  await app.open("Ping")
  await toggle(app, "Edit YAML")
  await write(app, "name: Ping\nmethod: GET\nurl: a\ntests: ")
  await app.page.keyboard.type("./scr")
  await expect(completions(app)).toHaveText(["scripts/"])
  await app.page.keyboard.press("Enter")
  await expect(completions(app)).toHaveText(["login.js"])
  await app.page.keyboard.press("Enter")
  await expect(editor(app)).toContainText("tests: ./scripts/login.js")
})

test("edits the YAML of a folder, also without a file", async ({ app }) => {
  await app.open("users")
  // The key does nothing until the folder is loaded.
  await expect(app.page.getByRole("textbox", { name: "Name" })).toHaveValue(
    "users",
  )
  await app.page.keyboard.press("Meta+Alt+e")
  await expect(app.page.getByText("users/folder.yml")).toBeVisible()
  await expect(editor(app)).toBeFocused()
  await app.page.keyboard.type("met")
  await expect(completions(app).first()).toHaveText("meta")
  await app.page.keyboard.press("Enter")
  await expect(completions(app)).toHaveText(["name", "seq"])
  await app.page.keyboard.press("Enter")
  await app.page.keyboard.type("People # ours")
  await app.page.keyboard.press("Meta+s")
  await expect(app.row("People")).toBeVisible()
  expect(await app.read("users/folder.yml")).toBe(
    "meta:\n  name: People # ours",
  )
  await app.page.keyboard.press("Meta+Alt+e")
  await expect(app.page.getByRole("textbox", { name: "Name" })).toHaveValue(
    "People",
  )
})

test("leaves the YAML with the keyboard", async ({ app }) => {
  await app.open("Ping")
  await app.page.keyboard.press("Meta+Alt+e")
  await expect(editor(app)).toBeFocused()
  // Escape closes a list of completions first.
  const { keyboard } = app.page
  await keyboard.press("Meta+ArrowDown")
  await keyboard.press("Enter")
  await keyboard.type("he")
  await expect(completions(app).first()).toHaveText("headers")
  await keyboard.press("Escape")
  await expect(completions(app)).toHaveCount(0)
  await expect(editor(app)).toBeFocused()
  await keyboard.press("Backspace")
  await keyboard.press("Backspace")
  await keyboard.press("Escape")
  await expect(editor(app)).toBeHidden()
  await expect(more(app)).toBeVisible()

  // The button that closes it is before the text.
  const close = app.button("Close YAML")
  await keyboard.press("Meta+Alt+e")
  await expect(editor(app)).toBeFocused()
  await keyboard.press("Shift+Tab")
  await expect(close).toBeFocused()
  await keyboard.press("Tab")
  await expect(editor(app)).toBeFocused()
  await keyboard.press("Shift+Tab")
  await keyboard.press("Shift+Tab")
  await expect(app.url()).toBeFocused()
  await keyboard.press("Tab")
  await keyboard.press("Shift+Tab")
  await keyboard.press("Enter")
  await expect(editor(app)).toBeHidden()

  // Its letter is that of the menu.
  await keyboard.press("Meta+Alt+e")
  await expect(editor(app)).toBeFocused()
  await keyboard.press("Shift+Tab")
  await keyboard.press("g")
  await keyboard.press("o")
  await expect(close).toBeFocused()
  await keyboard.press("Enter")
  await expect(editor(app)).toBeHidden()
})
