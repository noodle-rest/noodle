import { expect, test, type App } from "./app"

const oauth = (app: App, more = "grant_type: client_credentials") =>
  `auth:\n  type: oauth2\n  ${more}\n  access_token_url: ${app.api}/token\n  client_id: shop\n  client_secret: s3cret\n  credentials_placement: body\n`
const auth = (app: App) => app.request().getByRole("button", { name: /^Auth/ })
const get = (app: App) =>
  app.request().getByRole("button", { name: "Get token", exact: true })
const token = (app: App, name: string) =>
  app.request().getByRole("button", { name, exact: true })
async function run(app: App, command: string) {
  await app.page.keyboard.press("Meta+p")
  await app.page
    .getByRole("combobox", { name: "Search commands" })
    .fill(command)
  await app.page.keyboard.press("Enter")
}

test("gets, copies, renews, and clears an OAuth 2 token", async ({
  app,
  page,
}) => {
  await app.write(
    "ping.yml",
    `name: Ping\nmethod: GET\nurl: $base_url/ping\n${oauth(app)}`,
  )
  await app.open("Ping")
  await auth(app).click()
  await get(app).click()
  await expect(app.request()).toContainText("Expires in 42 min")
  await token(app, "Copy token").click()
  await expect(token(app, "Copied")).toBeVisible()
  await app.fillUrl("")
  await page.keyboard.press("Meta+v")
  await expect(app.url()).toHaveText("tok-1")

  await token(app, "Clear token").click()
  await expect(get(app)).toBeVisible()
  // A send gets one too.
  await app.fillUrl("$base_url/ping")
  await app.button("Send").click()
  await expect(app.request()).toContainText("Expires in 42 min")
  await token(app, "Clear token").click()
  await expect(get(app)).toBeVisible()
  // The same with the keyboard, for which Enter on the row still opens the types.
  await run(app, "Get an OAuth 2 token")
  await expect(app.request()).toContainText("Expires in 42 min")
  await run(app, "Clear the OAuth 2 token")
  await expect(get(app)).toBeVisible()
  await auth(app).click()
  await page.keyboard.press("Escape")
  await page.keyboard.press("Enter")
  await page.keyboard.press("ArrowUp")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("listbox")).toBeVisible()
})

test("says why the provider refused, until the auth changes", async ({
  app,
}) => {
  await app.write(
    "ping.yml",
    `name: Ping\nmethod: GET\nurl: $base_url/ping\n${oauth(app).replace("client_id: shop", "client_id: bad")}`,
  )
  await app.open("Ping")
  await auth(app).click()
  await get(app).click()
  await expect(
    app.request().getByText("The provider refused: invalid_client"),
  ).toBeVisible()
  await app.request().getByLabel("Client ID").click()
  await app.page.keyboard.type("-new")
  await expect(app.request().getByText("The provider refused")).toBeHidden()
})

test("keeps a token that takes long with its environment, and says a late refusal", async ({
  app,
  page,
}) => {
  await app.write(
    "ping.yml",
    `name: Ping\nmethod: GET\nurl: $base_url/ping\n${oauth(app).replace("client_id: shop", "client_id: $client")}`,
  )
  const local = await app.read(".environments/local.env")
  await app.write(".environments/local.env", `${local}\nclient=late\n`)
  await app.write(".environments/other.env", `${local}\nclient=shop\n`)
  await page.reload()
  await app.open("Ping")
  await auth(app).click()
  await get(app).click()
  await expect(app.request().getByText("Getting a token")).toBeVisible()

  await page.keyboard.press("Meta+u")
  await expect(
    page.getByRole("button", { name: "Environment: other" }),
  ).toBeVisible()
  await get(app).click()
  await expect(app.request()).toContainText("Expires in 42 min")
  app.push('{"error":"access_denied"}')
  app.endStream()
  await expect(page.getByRole("alert")).toContainText(
    "The provider refused: access_denied",
  )
  await expect(app.request()).not.toContainText("refused")
})

test("waits for the browser, and stops waiting", async ({ app }) => {
  await app.write(
    "ping.yml",
    `name: Ping\nmethod: GET\nurl: $base_url/ping\n${oauth(app, `grant_type: authorization_code\n  authorization_url: ${app.api}/authorize`)}`,
  )
  await app.open("Ping")
  await auth(app).click()
  await get(app).click()
  await expect(
    app.request().getByText("Waiting for your browser"),
  ).toBeVisible()
  // It waits also while another request is open.
  await app.row("users").click()
  await app.open("Ping")
  await app.request().getByRole("button", { name: "Cancel" }).click()
  await expect(get(app)).toBeVisible()
  await expect(app.request().getByRole("status")).toHaveCount(0)
})

test("has the token of an inherited auth, and of its folder", async ({
  app,
}) => {
  await app.write("users/folder.yml", `meta:\n  name: Users\n${oauth(app)}`)
  await app.page.reload()
  await app.row("Users").click()
  await app.open("List users")
  await auth(app).click()
  await get(app).click()
  await expect(app.request()).toContainText("Expires in 42 min")
  await app.request().getByRole("button", { name: "Open folder auth" }).click()
  const folder = app.page.getByRole("region", { name: "Folder" })
  await expect(folder).toContainText("Expires in 42 min")
})

test("says nothing of a refusal of the auth from before a change", async ({
  app,
}) => {
  await app.write(
    "ping.yml",
    `name: Ping\nmethod: GET\nurl: $base_url/ping\n${oauth(app).replace("client_id: shop", "client_id: late")}`,
  )
  await app.open("Ping")
  await auth(app).click()
  await get(app).click()
  await expect(app.request().getByText("Getting a token")).toBeVisible()
  await app.request().getByLabel("Client ID").click()
  await app.page.keyboard.type("-new")
  app.push('{"error":"access_denied"}')
  app.endStream()
  await expect(app.request().getByText("Getting a token")).toBeHidden()
  await expect(app.request()).not.toContainText("refused")
})
