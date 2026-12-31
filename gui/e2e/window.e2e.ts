import { writeFile } from "node:fs/promises"
import { join } from "node:path"
import type { Locator } from "@playwright/test"
import { expect, test } from "./app"

test("opens and closes the command palette", async ({ app, page }) => {
  await app.open("Ping")
  const palette = app.dialog("Search commands")
  await app.url().click()
  await page.keyboard.press("Meta+p")
  await expect(palette).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(palette).toBeHidden()
  await expect(app.url()).toBeFocused()

  await app.request().getByRole("button", { name: "Headers" }).click()
  await page
    .getByRole("contentinfo")
    .getByRole("button", { name: "commands" })
    .click()
  await expect(palette).toBeVisible()
  await page.mouse.click(5, 300)
  await expect(palette).toBeHidden()

  await page.keyboard.press("Meta+p")
  await page.keyboard.type("request del")
  await expect(palette.getByRole("option")).toHaveText(/^Delete request/)
  await expect(palette.locator("mark")).toHaveText(["Del", "request"])
  await palette.getByRole("combobox").fill("no such command")
  await expect(palette).toContainText("Nothing matches")
  await palette.getByRole("combobox").fill("generate")
  await page.keyboard.press("Enter")
  await expect(app.dialog("Generate code")).toBeVisible()
})

test("moves through a picker with the arrows", async ({ app, page }) => {
  await page.keyboard.press("Meta+f")
  const chosen = page.getByRole("option", { selected: true })
  const first = await chosen.textContent()
  await page.keyboard.press("ArrowDown")
  await expect(chosen).not.toHaveText(first!)
  await page.keyboard.press("ArrowUp")
  await expect(chosen).toHaveText(first!)
  await page.keyboard.press("ArrowUp") // Around, to the last one.
  await expect(chosen).toContainText("Ping")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("main", { name: "Ping" })).toBeVisible()
  await expect(app.url()).toBeVisible()
})

test("cancels a form with Escape and with the button", async ({
  app,
  page,
}) => {
  const form = app.dialog("New request")
  for (const close of [
    () => page.keyboard.press("Escape"),
    () => form.getByRole("button", { name: "Cancel" }).click(),
  ]) {
    await page.keyboard.press("Meta+n")
    await form.getByLabel("Name").fill("Never saved")
    await close()
    await expect(form).toBeHidden()
  }
  await expect(app.row("Never saved")).toBeHidden()
})

test("generates and copies client code", async ({ app, page }) => {
  await app.open("Ping")
  await app.button("Generate code").click()
  const dialog = app.dialog("Generate code")
  const code = dialog.getByLabel("Generated code")
  await expect(code).toContainText("/ping")
  await expect(code).not.toContainText(app.api)
  await dialog.getByRole("button", { name: "Fill in variables" }).click()
  await expect(code).toContainText(`${app.api}/ping`)
  await page.keyboard.press("c")
  await expect(dialog.getByRole("button", { name: "Copied" })).toBeVisible()
  await expect(dialog.getByRole("button", { name: "Copy" })).toBeVisible()
})

test("generates the values of the body in the client code", async ({
  app,
  page,
}) => {
  await app.write(
    "ping.yml",
    "name: Ping\nmethod: POST\nurl: $base_url/ping\nbody_type: json\nbody: '{\"at\": $time.iso(0)}'\n",
  )
  await page.reload()
  await app.open("Ping")
  await app.button("Generate code").click()
  const code = app.dialog("Generate code").getByLabel("Generated code")
  await expect(code).toContainText("$time.iso(0)")
  await page.keyboard.press("i")
  await expect(code).toContainText("1970-01-01T00:00:00.000Z")
  await expect(code).toContainText(`${app.api}/ping`)
})

test("copies no code of the choices before", async ({ app, page }) => {
  let answers = Promise.resolve()
  await page.routeWebSocket(/localhost/, (socket) => {
    socket.connectToServer().onMessage(async (message) => {
      await answers
      socket.send(message)
    })
  })
  await page.reload()
  await app.open("Ping")
  await app.button("Generate code").click()
  const dialog = app.dialog("Generate code")
  const copy = dialog.getByRole("button", { name: "Copy" })
  await expect(copy).toBeEnabled()

  let answer = () => {}
  answers = new Promise((resolve) => (answer = resolve))
  await dialog.getByRole("button", { name: "Fill in variables" }).click()
  await expect(copy).toBeDisabled()
  await page.keyboard.press("c")
  answer()
  await expect(copy).toBeEnabled()
  await expect(dialog.getByRole("button", { name: "Copied" })).toBeHidden()
})

test("says when the code cannot be copied", async ({ app, page }) => {
  await app.open("Ping")
  await page.evaluate(() => {
    navigator.clipboard.writeText = () => Promise.reject(new Error("No access"))
  })
  await app.button("Generate code").click()
  const dialog = app.dialog("Generate code")
  const copy = dialog.getByRole("button", { name: "Copy" })
  await copy.click()
  await expect(dialog.getByRole("alert")).toHaveText("No access")
  // The message took the place of the code, so there is nothing to copy.
  await expect(copy).toBeDisabled()
})

test("previews themes and saves only the chosen one", async ({ app, page }) => {
  const background = () =>
    page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const before = await background()
  await page.keyboard.press("Meta+t")
  await page.keyboard.type("dracula")
  await expect.poll(background).not.toBe(before)
  await page.keyboard.press("Escape")
  await expect.poll(background).toBe(before)
  expect(await app.config()).not.toContain("dracula")

  await page.keyboard.press("Meta+t")
  await page.keyboard.type("dracula")
  await page.keyboard.press("Enter")
  await expect.poll(app.config).toContain("theme: dracula")
})

test("hides the sidebar, expands a pane, and changes the layout", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  const sidebar = page.locator("aside")
  await page.keyboard.press("Meta+b")
  await expect(sidebar).toHaveAttribute("inert")
  await page.getByRole("button", { name: "Sidebar", exact: true }).click()
  await expect(sidebar).not.toHaveAttribute("inert")

  await page.keyboard.press("g")
  await page.keyboard.press("h")
  await page.keyboard.press("F2")
  await expect(page.locator('[data-pane="response"]')).toHaveAttribute("inert")
  await page.keyboard.press("F2")
  await expect(app.response()).not.toHaveAttribute("inert")

  const isBeside = async () => {
    const [request, response] = await Promise.all([
      app.request().boundingBox(),
      app.response().boundingBox(),
    ])
    return request!.y === response!.y
  }
  const before = await isBeside()
  await page.keyboard.press("Meta+l")
  await expect.poll(isBeside).toBe(!before)
  await expect
    .poll(app.config)
    .toContain(`layout: ${before ? "stacked" : "side-by-side"}`)
  // The button in the title bar changes it back.
  await page.getByRole("button", { name: /the panes/ }).click()
  await expect.poll(isBeside).toBe(before)
})

test("reopens the last request on its tabs", async ({ app, page }) => {
  await app.row("users").click()
  await app.open("List users")
  await app.request().getByRole("button", { name: "Params" }).click()
  await app.response().getByRole("button", { name: "Timeline" }).click()
  // The tabs are written last.
  await expect
    .poll(() => app.read(".noodle/ui-state.yml").catch(() => ""))
    .toContain("timeline")
  await page.reload()
  await expect(page.getByRole("main", { name: "List users" })).toBeVisible()
  for (const [pane, tab] of [
    [app.request(), "Params"],
    [app.response(), "Timeline"],
  ] as const)
    await expect(pane.getByRole("button", { name: tab })).toHaveAttribute(
      "aria-pressed",
      "true",
    )
})

test("uses the keys of keybinds.yml", async ({ app, page }) => {
  const file = join(process.env.NOODLE_E2E_HOME!, ".config/noodle/keybinds.yml")
  await writeFile(file, "help_toggle: ctrl+j\n")
  try {
    await page.reload()
    await expect(app.row("Ping")).toBeVisible()
    await page.keyboard.press("F1")
    await expect(page.getByRole("dialog")).toBeHidden()
    await page.keyboard.press("Meta+j")
    await expect(app.dialog("Keyboard shortcuts")).toBeVisible()
  } finally {
    await writeFile(file, "")
  }
})

test("finds a request with the button in the header", async ({ app, page }) => {
  await page
    .getByRole("banner")
    .getByRole("button", { name: "Find a request" })
    .click()
  await page.getByPlaceholder("Find request").fill("list")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("main", { name: "List users" })).toBeVisible()
  await expect(app.row("List users")).toBeVisible()
})

test("shows all shortcuts from the start", async ({ app, page }) => {
  await page.setViewportSize({ width: 760, height: 520 })
  await page.keyboard.press("F1")
  const help = app.dialog("Keyboard shortcuts")
  await expect(help.getByText("Commands")).toBeInViewport()
  await expect(help.getByRole("button", { name: "Close" })).toBeInViewport()
  await page.keyboard.press("End")
  // Not a text: which one is last depends on how the groups fill the columns.
  const isAtEnd = () =>
    help
      .locator(".scroll")
      .evaluate(
        (list) =>
          list.scrollTop > 0 &&
          list.scrollHeight - list.clientHeight - list.scrollTop < 2,
      )
  await expect.poll(isAtEnd).toBe(true)
})

test("switches the environment and discards changes from every pane", async ({
  app,
  page,
}) => {
  await app.write(
    "ping.yml",
    "name: Ping\nmethod: GET\nurl: $base_url/:id\npath_params:\n  - name: id\n    value: ping\n",
  )
  await app.open("Ping")
  await app.button("Send").click()
  await expect(app.response().getByLabel("Response body")).toContainText("ping")
  await app.request().getByRole("button", { name: /^Path/ }).click()
  const environments = page.getByPlaceholder("Switch environment")
  const discard = app.dialog(/^Discard/)
  // A letter still goes into a text.
  await app.url().click()
  await page.keyboard.press("End")
  await page.keyboard.type("e")
  await expect(app.url()).toHaveText(/ide$/)
  await expect(environments).toHaveCount(0)

  const places = [
    app.row("Ping"),
    page.locator('[data-pane="url"] .pick'),
    app.request(),
    app.request().getByLabel("Name").first(), // Only for reading.
    app.response(),
    app.response().getByLabel("Response body"),
    page.locator(".titlebar .keyed").first(),
  ]
  for (const place of places) {
    await place.focus()
    await page.keyboard.press("e")
    await expect(environments).toBeFocused()
    await page.keyboard.press("Escape")
    await expect(environments).toHaveCount(0)
  }
  for (const place of [places[1]!, places[5]!]) {
    await place.focus()
    await page.keyboard.press("Meta+r")
    await expect(discard).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(discard).toHaveCount(0)
  }
  await page.keyboard.press("F3")
  await page.locator('[data-pane="url"] .pick').focus()
  await page.keyboard.press("e")
  await expect(environments).toBeFocused()
})

test("hides a pane by dragging its divider past the limit", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  const sidebar = page.locator("aside")
  const request = page.locator('[data-pane="request"]')
  const response = page.locator('[data-pane="response"]')
  /** Until the panes stop moving. A cursor blinks forever. */
  const settled = () =>
    page.waitForFunction(() =>
      document
        .getAnimations()
        .every((it) => it.effect!.getComputedTiming().endTime === Infinity),
    )
  /** Drags a divider to a place, and leaves the button down. */
  const drag = async (name: string, x: number, y: number) => {
    // While the panes still move, the divider is somewhere else.
    await settled()
    const divider = page.getByRole("separator", { name })
    const box = (await divider.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(x, y)
  }
  const size = async (pane: Locator) => {
    const { width, height } = (await pane.boundingBox())!
    return [Math.round(width), Math.round(height)]
  }
  const before = await size(sidebar)
  const [width, height] = before as [number, number]

  // It stops at its limit first. 8 pixels of its column are a margin.
  await drag("Resize the sidebar", 150, 300)
  await expect.poll(() => size(sidebar)).toEqual([192, height])
  await expect(sidebar).not.toHaveAttribute("inert")
  await page.mouse.move(60, 300)
  await expect(sidebar).toHaveAttribute("inert")
  // The same drag brings it back.
  await page.mouse.move(264, 300)
  await expect(sidebar).not.toHaveAttribute("inert")
  await expect.poll(() => size(sidebar)).toEqual([252, height])
  await page.mouse.move(20, 300)
  await page.mouse.up()
  await expect(sidebar).toHaveAttribute("inert")
  // Later its key does, with the size from before the drag.
  await page.keyboard.press("Meta+b")
  await expect(sidebar).not.toHaveAttribute("inert")
  await expect.poll(() => size(sidebar)).toEqual(before)

  const { width: right, height: bottom } = page.viewportSize()!
  for (let layout = 0; layout < 2; layout++) {
    await settled()
    const both = await size(request)
    for (const [x, y, gone, left] of [
      [right - 20, bottom - 50, response, request],
      [width + 20, 100, request, response],
    ] as const) {
      await drag("Resize request and response", x, y)
      await page.mouse.up()
      await expect(gone).toHaveAttribute("inert")
      await expect(left).not.toHaveAttribute("inert")
      // The button in the footer brings it back, from every pane.
      await app.url().click()
      await page.getByRole("button", { name: "F2 show both" }).click()
      await expect(gone).not.toHaveAttribute("inert")
      await expect.poll(() => size(request)).toEqual(both)
    }
    await page.keyboard.press("Meta+l")
    await expect.poll(() => size(request)).not.toEqual(both)
  }
})

test("types nothing in the URL after the focus left it", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  await app.fillUrl("$base_url/ping")
  await app.response().getByRole("button", { name: "Headers" }).click()
  await page.keyboard.press("x")
  await expect(app.url()).toHaveText("$base_url/ping")
  // The cursor is where it was once the URL has the focus again.
  await page.keyboard.press("Escape")
  await page.keyboard.press("g")
  await page.keyboard.press("u")
  await expect(app.url()).toBeFocused()
  await page.keyboard.type("2")
  await expect(app.url()).toHaveText("$base_url/ping2")
})

test("selects no text with a click beside it that moves a little", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  await app.request().getByRole("button", { name: "Assert" }).click()
  const { x, y, width, height } = (await app.request().boundingBox())!
  for (const part of [0.2, 0.5, 0.8]) {
    await page.mouse.move(x + width * part, y + height - 60)
    await page.mouse.down()
    await page.mouse.move(x + width * part + 1, y + height - 60, { steps: 2 })
    await page.mouse.up()
    await expect(app.request().locator(".kv :focus")).toHaveCount(0)
  }

  // A drag inside a text still selects it.
  const url = (await app.url().boundingBox())!
  await page.mouse.move(url.x + 2, url.y + url.height / 2)
  await page.mouse.down()
  await page.mouse.move(url.x + 90, url.y + url.height / 2, { steps: 5 })
  await page.mouse.up()
  expect(await page.evaluate(() => String(getSelection()))).not.toBe("")
})

test("shows the name of an icon soon, for the mouse and the keyboard", async ({
  app,
  page,
}) => {
  await app.open("Ping")
  const tip = page.locator(".tooltip")
  const code = app.button("Generate code")
  const send = app.button("Send")
  await expect(tip).toBeHidden()

  await code.hover()
  await expect(tip).toHaveText("Generate code")
  // Only this one, not that of the system, and the button keeps its name.
  await expect(code).toHaveAttribute("title", "")
  await expect(code).toBeVisible()
  await send.hover()
  await expect(tip).toHaveText("Send")
  await expect(code).toHaveAttribute("title", "Generate code")
  const at = (await tip.boundingBox())!
  const button = (await send.boundingBox())!
  expect(at.y).toBeGreaterThanOrEqual(button.y + button.height)
  expect(at.x + at.width).toBeLessThanOrEqual(page.viewportSize()!.width)

  await page.mouse.move(5, 300)
  await expect(tip).toBeHidden()

  await send.click()
  const save = app.button("Save")
  // On one line, also at the edge of the window after a shorter one there.
  await page
    .locator(".titlebar")
    .getByRole("button", { name: "Settings", exact: true })
    .hover()
  await expect(tip).toHaveText("Settings")
  await save.hover()
  await expect(tip).toHaveText("Save to a file")
  expect((await tip.boundingBox())!.height).toBeLessThan(30)

  await page.mouse.move(5, 300)
  await expect(tip).toBeHidden()
  await page.keyboard.press("Meta+Alt+e")
  // Again too, after the focus was somewhere else.
  for (let time = 0; time < 2; time++) {
    await page.keyboard.press("Shift+Tab")
    await expect(app.button("Close YAML")).toBeFocused()
    await expect(tip).toBeVisible()
    await expect(tip).toHaveText("Close YAML")
    await page.keyboard.press("Tab")
    await expect(tip).toBeHidden()
  }
  // Also the icon under the mouse.
  await app.button("Close YAML").hover()
  await expect(tip).toBeVisible()
  await page.keyboard.press("Shift+Tab")
  await expect(app.button("Close YAML")).toBeFocused()
  await expect(tip).toHaveText("Close YAML")
  await expect(tip).toBeVisible()
  await page.mouse.move(5, 300)
  await page.keyboard.press("Escape")
  await expect(tip).toBeHidden()

  // Above the dialog.
  await code.click()
  await expect(tip).toBeHidden()
  const close = app
    .dialog("Generate code")
    .getByRole("button", { name: "Close" })
  await close.hover()
  await expect(tip).toContainText("Close")
  await close.click()
  await expect(tip).toBeHidden()
})

test("does with a click on the footer what its key does", async ({
  app,
  page,
}) => {
  const footer = page.getByRole("contentinfo", { name: "Shortcuts" })
  const click = (name: string) =>
    footer.getByRole("button", { name: new RegExp(` ${name}$`) }).click()
  const main = page.getByRole("main")

  // The selected row, all of them, and a result.
  await page.keyboard.press("F5")
  await click("select")
  await expect(main.getByText("0 selected")).toBeVisible()
  await click("select all")
  await expect(main.getByText("2 selected")).toBeVisible()
  await page.keyboard.press("Control+Enter")
  const result = main.locator(".ran").getByRole("button", { name: "Ping" })
  await expect(result).toBeEnabled()
  await page.keyboard.press("End")
  await expect(result).toBeFocused()
  await click("open")
  const details = page.getByRole("region", { name: "Result" })
  await expect(details).toBeVisible()
  await click("close")
  await expect(details).toBeHidden()
  await expect(result).toBeFocused()
  await click("open")
  await click("open request")
  await expect(page.getByRole("main", { name: "Ping" })).toBeVisible()

  // The text that has the focus: a body, whose first line folds.
  await app.fillUrl(`${app.api}/users.json`)
  await app.button("Send").click()
  const body = app.response().locator(".cm-content")
  await expect(body).toContainText("total")
  await body.click({ position: { x: 5, y: 5 } })
  await click("fold")
  await expect(body).not.toContainText("total")

  await app.request().getByRole("button", { name: "More" }).click()
  await page.getByRole("menuitem", { name: "Documentation" }).click()
  const text = page.getByRole("textbox", { name: "Documentation" })
  await text.click()
  await page.keyboard.type("one")
  await page.keyboard.press("Meta+a")
  await click("bold")
  await expect(text).toHaveText("**one**")
  await click("close")
  await expect(text).toBeHidden()

  await page.keyboard.press("g")
  await expect(footer.getByText("to jump")).toBeVisible()
  await click("dismiss")
  await expect(footer.getByText("to jump")).toBeHidden()
})

test.describe("outside macOS, where the window has no menu", () => {
  test.use({ userAgent: "Mozilla/5.0 (X11; Linux) AppleWebKit/605.1.15" })

  test("Ctrl+Q asks before it quits with unsaved changes", async ({
    app,
    page,
  }) => {
    await app.open("Ping")
    await app.url().click()
    await page.keyboard.insertText("x")
    await expect(app.unsaved("Ping")).toBeVisible()
    await page.keyboard.press("Control+q")
    await expect(app.dialog("Quit without saving?")).toBeVisible()
  })

  test("undoes and redoes in a plain field", async ({ app, page }) => {
    await app.open("Ping")
    await page.keyboard.press("Control+n")
    const name = app.dialog("New request").getByLabel("Name")
    await name.pressSequentially("abc")
    await page.keyboard.press("Control+z")
    await expect(name).toHaveValue("")
    await page.keyboard.press("Control+Shift+z")
    await expect(name).toHaveValue("abc")
    // A Russian keyboard.
    const russian = { key: "я", code: "KeyZ", ctrlKey: true }
    await name.dispatchEvent("keydown", russian)
    await expect(name).toHaveValue("")
    await name.dispatchEvent("keydown", {
      ...russian,
      key: "Я",
      shiftKey: true,
    })
    await expect(name).toHaveValue("abc")
  })
})

test("draws the buttons of the window where the system does not", async ({
  app,
  page,
}) => {
  const button = (name: string) =>
    page.getByRole("button", { name: `${name} window` })
  await app.open("Ping")
  await expect(button("Close")).toHaveCount(0)

  // The browser shell takes this for a window without a title bar.
  await page.evaluate(() => localStorage.setItem("noodle-window", "restore"))
  await page.reload()
  await page.setViewportSize({ width: 760, height: 480 })
  await app.url().click()
  await button("Maximize").click()
  await expect(app.url()).toBeFocused()
  await button("Restore").click()
  await expect(button("Maximize")).toBeVisible()
  const pressed = () =>
    page.evaluate(() => localStorage.getItem("noodle-window"))
  for (const name of ["Minimize", "Close"]) {
    await button(name).click()
    await expect.poll(pressed).toBe(name.toLowerCase())
  }

  // Also over an open dialog, which stays open.
  await page.keyboard.press("F4")
  const { x, y, width } = (await button("Maximize").boundingBox())!
  await page.mouse.click(x + width / 2, y + 10)
  await expect.poll(pressed).toBe("maximize")
  await expect(app.dialog("Settings")).toBeVisible()
  await page.keyboard.press("Escape")

  // They cover nothing, also in the smallest window.
  const settings = await page
    .getByRole("banner")
    .getByRole("button", { name: "Settings", exact: true })
    .boundingBox()
  const first = await button("Minimize").boundingBox()
  expect(settings!.x + settings!.width).toBeLessThan(first!.x)
})
