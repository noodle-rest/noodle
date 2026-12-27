import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { expect, test } from "bun:test"
import { createServer } from "vite"
import config from "../../vite.web.config"

const start = (server: object) =>
  createServer({
    ...config,
    configFile: false,
    logLevel: "silent",
    server: { ...config.server, ...server },
  })

test("relays noodle to its own page only", async () => {
  const home = await mkdtemp(join(tmpdir(), "noodle-web-"))
  const realHome = process.env.HOME
  process.env.HOME = home
  const server = await start({ port: 0 })
  const sockets: WebSocket[] = []
  try {
    await server.listen()
    const { port } = server.httpServer!.address() as { port: number }
    const open = (token: string, origin: string) =>
      new Promise<WebSocket | null>((resolve) => {
        const socket = new WebSocket(`ws://localhost:${port}/?token=${token}`, {
          headers: { origin, "sec-websocket-protocol": "vite-hmr" },
        } as never)
        socket.onopen = () => resolve(socket)
        socket.onerror = () => resolve(null)
        sockets.push(socket)
      })

    expect(await open("wrong", "https://example.com")).toBeNull()
    const page = await fetch(`http://localhost:${port}/@vite/client`, {
      headers: { origin: "http://localhost:3000" },
    })
    expect(page.headers.get("access-control-allow-origin")).toBeNull()

    const token = server.config.webSocketToken
    const socket = (await open(token, `http://localhost:${port}`))!
    const reply = new Promise<unknown>((resolve) => {
      socket.onmessage = ({ data }) => {
        const message = JSON.parse(data)
        if (message.event === "noodle:message")
          resolve(JSON.parse(message.data))
      }
    })
    const send = (event: string, data?: string) =>
      socket.send(JSON.stringify({ type: "custom", event, data }))
    send("noodle:connect")
    send("noodle:send", JSON.stringify({ id: 1, method: "settings" }))
    expect(await reply).toMatchObject({ id: 1, result: { collections: [] } })
  } finally {
    for (const socket of sockets) socket.close()
    await server.close()
    process.env.HOME = realHome
    await rm(home, { recursive: true, force: true })
  }
  // It starts Vite and noodle, which can take long on a machine of the workflow.
}, 30_000)

test("refuses to listen beyond this computer", async () => {
  await expect(start({ host: true })).rejects.toThrow("only runs on localhost")
})
