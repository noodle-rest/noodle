import { expect, test, type App } from "./app"

const TEXT = [
  "# People",
  "Use **one** [token](https://example.com) and `code`.",
  "",
  "- first",
  "- [ ] open",
  "",
  "> quoted",
  "",
  "| a | b |",
  "| - | - |",
  "| 1 | *2* |",
  "",
  "<img src=x onerror=alert(1)>",
  "![photo](https://example.com/a.png)",
  "",
].join("\n")

const text = ({ page }: App) =>
  page.getByRole("textbox", { name: "Documentation" })
const tab = ({ page }: App, region: string) =>
  page
    .getByRole("region", { name: region })
    .getByRole("button", { name: /^Documentation/ })

/** Runs a command of the palette, which gives the focus back to the text. */
async function choose(app: App, name: string) {
  await app.page.keyboard.press("Meta+p")
  await app.page.keyboard.type(name)
  await app.page.keyboard.press("Enter")
  await expect(text(app)).toBeFocused()
}

const more = ({ page }: App, region: string) =>
  page
    .getByRole("region", { name: region })
    .getByRole("button", { name: "More" })

/** Opens it with the menu; it is never a tab. */
async function open(app: App, region: string) {
  await more(app, region).click()
  await app.page.getByRole("menuitem", { name: "Documentation" }).click()
  await expect(text(app)).toBeVisible()
  await expect(more(app, region)).toBeHidden()
  await expect(tab(app, region)).toBeHidden()
}

test("documents a request in the place of its tabs", async ({ app, page }) => {
  await app.open("Ping")
  const shown = (name: string) =>
    app.request().getByRole("button", { name, exact: true })
  await shown("Auth").click()
  await open(app, "Request")
  await expect(shown("Auth")).toBeHidden()
  await text(app).click()
  await page.keyboard.type("# Health\n- one\ntwo")
  // The list goes on by itself, and the signs are away from the cursor.
  await expect(text(app).locator(".md-h1")).toHaveText("Health")
  await expect(text(app).locator(".md-bullet")).toHaveCount(2)
  await page.keyboard.press("Meta+s")
  await expect
    .poll(() => app.read("ping.yml"))
    .toContain("description: |-\n  # Health\n  - one\n  - two\n")
  // It goes back to the tab from before, and the menu says that there is a text.
  // The response keeps the tab that was opened meanwhile.
  await app.response().getByRole("button", { name: "Network" }).click()
  await app.button("Close documentation").click()
  await expect(text(app)).toBeHidden()
  await expect(shown("Auth")).toHaveAttribute("aria-pressed", "true")
  await expect(
    app.response().getByRole("button", { name: "Network" }),
  ).toHaveAttribute("aria-pressed", "true")
  await more(app, "Request").click()
  await expect(page.getByRole("menuitem").getByLabel("Not empty")).toBeVisible()
  await page.keyboard.press("Escape")

  // With the keyboard: its letter, and the command palette.
  await page.keyboard.press("g")
  await page.keyboard.press("w")
  await expect(app.request().locator(".toolbar")).toBeFocused()
  await page.keyboard.press("g")
  await page.keyboard.press("w")
  await expect(shown("Auth")).toHaveAttribute("aria-pressed", "true")
  // The arrows reach the button that closes it.
  await page.keyboard.press("g")
  await page.keyboard.press("w")
  await expect(app.request().locator(".toolbar")).toBeFocused()
  await page.keyboard.press("ArrowRight")
  await expect(app.button("Close documentation")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(shown("Auth")).toHaveAttribute("aria-pressed", "true")
  // Escape closes it from its text too.
  await page.keyboard.press("g")
  await page.keyboard.press("w")
  await page.keyboard.press("Enter")
  await expect(text(app)).toBeFocused()
  await page.keyboard.press("Escape")
  await expect(shown("Auth")).toHaveAttribute("aria-pressed", "true")
  await page.keyboard.press("Meta+p")
  await page.keyboard.type("documentation")
  await page.keyboard.press("Enter")
  await expect(text(app)).toBeVisible()

  // The YAML goes over it.
  await page.keyboard.press("Meta+Alt+e")
  await expect(text(app)).toBeHidden()
  await page.keyboard.press("Meta+Alt+e")
  await expect(text(app)).toBeVisible()

  // The next session opens it again, but not without its text.
  await page.reload()
  await text(app).click()
  await page.keyboard.press("Meta+a")
  await page.keyboard.press("Backspace")
  await page.keyboard.press("Meta+s")
  await expect.poll(() => app.read("ping.yml")).not.toContain("description")
  await page.reload()
  await expect(shown("Headers")).toHaveAttribute("aria-pressed", "true")
  await expect(text(app)).toBeHidden()
})

test("shows the signs only at the cursor", async ({ app, page }) => {
  await app.write(
    "users/folder.yml",
    `description: ${JSON.stringify(TEXT.trim())}\n`,
  )
  await app.open("users")
  await open(app, "Folder")
  const shown = text(app)
  await expect(shown.locator(".md-h1")).toHaveText("People")
  await expect(shown.locator(".md-bold")).toHaveText("one")
  await expect(shown.locator("td")).toHaveText(["1", "2"])
  await expect(shown.locator(".md-link").first()).toHaveAttribute(
    "data-tip",
    "https://example.com",
  )
  await expect(shown).not.toContainText("**")
  // Nothing of the text becomes a part of the page.
  await expect(shown.locator("a, img:not(.cm-widgetBuffer)")).toHaveCount(0)
  await expect(shown).toContainText("<img src=x onerror=alert(1)>")

  await shown.locator(".md-bold").click()
  await expect(shown).toContainText("**one**")
  await expect(shown.locator(".md-h1")).toHaveText("People")
  await shown.locator(".md-h1").click()
  await expect(shown.locator(".md-h1")).toHaveText("# People")
  await expect(shown).not.toContainText("**")
  // A table shows its text on a click, and with the arrows.
  await shown.locator("td").first().click()
  await expect(shown).toContainText("| 1 | *2* |")
  await expect(shown.locator("td")).toHaveCount(0)
  await expect(app.unsaved("users")).toBeHidden()

  await shown.getByRole("checkbox").click()
  await expect(app.unsaved("users")).toBeVisible()
  await page.keyboard.press("Meta+s")
  await expect.poll(() => app.read("users/folder.yml")).toContain("- [x] open")
})

test("formats with the buttons and the keys", async ({ app, page }) => {
  await app.open("Ping")
  await open(app, "Request")
  // Its buttons have the focus; Enter goes to the text.
  await expect(app.request().locator(".toolbar")).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(text(app)).toBeFocused()
  await page.keyboard.type("one two")
  await page.keyboard.press("Meta+b")
  await expect(text(app)).toContainText("one **two**")
  await expect(page.getByRole("complementary")).toBeVisible()
  await page.keyboard.press("Meta+b")
  await page.keyboard.press("Meta+i")
  await expect(text(app)).toContainText("one *two*")
  await app.button("Task list").click()
  await expect(text(app).getByRole("checkbox")).toBeVisible()
  await expect(text(app)).toBeFocused()
  await app.button("Bulleted list").click()
  await app.button("Heading").click()
  await expect(text(app).locator(".md-h1")).toHaveText("# one *two*")
  await page.keyboard.press("Shift+Tab")
  await expect(app.request().locator(".toolbar")).toBeFocused()
  await page.keyboard.press("Meta+s")
  await expect
    .poll(() => app.read("ping.yml"))
    .toContain("description: '# one *two*'")
  // Outside the text, the key has its usual action.
  await page.keyboard.press("Meta+b")
  await expect(page.getByRole("complementary")).toBeHidden()
})

test("documents the collection", async ({ app, page }) => {
  await page.getByRole("button", { name: "Collection settings" }).click()
  // Always in view here, like the tabs of the scripts.
  await tab(app, "Collection").click()
  await text(app).click()
  await page.keyboard.type("The **shop**")
  await choose(app, "Format: Quote")
  await tab(app, "Collection")
    .locator("..")
    .getByRole("button", { name: /^General/ })
    .click()
  await expect
    .poll(() => app.read("settings.yml"))
    .toContain("description: '> The **shop**'")
  await page.reload()
  await page.getByRole("button", { name: "Collection settings" }).click()
  await tab(app, "Collection").click()
  await expect(text(app).locator(".md-bold")).toHaveText("shop")
})

test("formats from the command palette, for the keyboard", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  await open(app, "Request")
  await text(app).click()
  await page.keyboard.type("one two")
  await page.keyboard.press("Shift+Alt+ArrowLeft")
  await choose(app, "Format: Strikethrough")
  await expect(text(app)).toContainText("one ~~two~~")
  await choose(app, "Format: Task list")
  await expect(text(app).getByRole("checkbox")).not.toBeChecked()
  await choose(app, "Check or uncheck the task")
  await expect(text(app).getByRole("checkbox")).toBeChecked()
})

test("shows a change of the file without saving it again", async ({
  app,
  page,
}) => {
  const settings = await app.read("settings.yml")
  await app.write("settings.yml", `${settings}description: before\n`)
  const saves: string[] = []
  page.on("websocket", (socket) =>
    socket.on("framesent", ({ payload }) => {
      if (String(payload).includes("changeCollection"))
        saves.push(String(payload))
    }),
  )
  await page.reload()
  await page.getByRole("button", { name: "Collection settings" }).click()
  await tab(app, "Collection").click()
  await expect(text(app)).toContainText("before")
  // The signs without a text stay on their own lines.
  await app.write(
    "settings.yml",
    `${settings}description: "#\\nafter\\n\\n-\\nlast"\n`,
  )
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await expect(text(app)).toContainText("after")
  await expect(text(app).locator(".cm-line")).toHaveCount(5)
  await tab(app, "Collection")
    .locator("..")
    .getByRole("button", { name: /^General/ })
    .click()
  // The next save goes after one of the text, if there is any.
  await page.getByLabel("Timeline entries").fill("7")
  await page.keyboard.press("Enter")
  await expect
    .poll(() => app.read("settings.yml"))
    .toContain("timeline_max_entries: 7")
  expect(saves).toHaveLength(1)
  expect(saves[0]).toContain("timelineMaxEntries")
})
