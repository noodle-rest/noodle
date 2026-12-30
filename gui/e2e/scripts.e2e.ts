import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { expect, test, type App } from "./app"

const REQUEST = "name: List users\nmethod: GET\nurl: $base_url/users\n"
const script = (text: string) => `scripts:\n  pre: ${text}\n`
const order = (app: App) =>
  app.page.getByRole("navigation", { name: "Execution order" })

/** The request in `users` with a script, its folder, and the collection. */
async function prepare(app: App) {
  const settings = await app.read("settings.yml")
  await app.write("settings.yml", settings + script("console.log(1)"))
  await app.write(
    "users/folder.yml",
    `meta:\n  name: Users\n${script("./sign.js")}`,
  )
  await app.write("sign.js", "console.log(2)\n")
  await app.write("users/list.yml", REQUEST + script("console.log(3)"))
  await app.page.reload()
  await app.row("Users").click()
  await app.open("List users")
  await app
    .request()
    .getByRole("button", { name: /^Pre Script/ })
    .click()
}

test("shows whose scripts run first, and opens them", async ({ app, page }) => {
  await prepare(app)
  await expect(order(app)).toHaveText("1shop2Users3List users")
  await order(app).getByRole("button", { name: "2 Users" }).click()
  const folder = page.getByRole("region", { name: "Folder" })
  await expect(folder.getByLabel("File", { exact: true })).toHaveText(
    "./sign.js",
  )

  // The same with the keyboard, from the text of the script.
  await app.open("List users")
  await app.request().getByRole("textbox", { name: "Pre Script" }).click()
  await page.keyboard.press("Meta+Alt+r")
  await expect(
    order(app).getByRole("button", { name: "List users" }),
  ).toBeFocused()
  await page.keyboard.press("ArrowLeft")
  await page.keyboard.press("ArrowLeft")
  await page.keyboard.press("Enter")
  await expect(
    page
      .getByRole("region", { name: "Collection" })
      .getByRole("textbox", { name: "Pre Script" }),
  ).toHaveText("console.log(1)")
})

test("shows no order for a script without others before it", async ({
  app,
}) => {
  await app.write(
    "ping.yml",
    `name: Ping\nmethod: GET\nurl: /\n${script("console.log(1)")}`,
  )
  await app.open("Ping")
  await app
    .request()
    .getByRole("button", { name: /^Pre Script/ })
    .click()
  await expect(
    app.request().getByRole("textbox", { name: "Pre Script" }),
  ).toBeVisible()
  await expect(order(app)).toHaveCount(0)
})

test("opens the file of a script in the editor", async ({ app, page }) => {
  await prepare(app)
  await order(app).getByRole("button", { name: "2 Users" }).click()
  const opened = () =>
    readFile(join(process.env.NOODLE_E2E_HOME!, "opened.txt"), "utf8").catch(
      () => "",
    )
  await app.button("Open in editor").click()
  await expect.poll(opened).toContain(join("shop", "sign.js"))

  await app.write(
    "users/folder.yml",
    `meta:\n  name: Users\n${script("./gone.js")}`,
  )
  await page.reload()
  await expect(app.button("Open in editor")).toBeVisible()
  await page.keyboard.press("Meta+Alt+x")
  await expect(page.getByRole("alert")).toContainText("./gone.js is missing")
})
