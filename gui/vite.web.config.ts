import { spawn, type ChildProcess } from "node:child_process"
import { fileURLToPath } from "node:url"
import { defineConfig, mergeConfig, type Plugin } from "vite"
import base from "./vite.config.ts"

// Runs the interface in a browser, for development only. Vite's own WebSocket
// takes the place of the desktop window and relays messages to `noodle serve`.

const path = (file: string) => fileURLToPath(new URL(file, import.meta.url))

function noodleBridge(): Plugin {
  return {
    name: "noodle-bridge",
    apply: "serve",
    configureServer(server) {
      // noodle runs scripts and returns secrets, so other computers must never
      // reach it, also not with `vite --host`.
      if (server.config.server.host !== "localhost")
        throw new Error("The browser version only runs on localhost.")

      const running = new WeakMap<object, ChildProcess>()
      server.ws.on("noodle:connect", (_, client) => {
        running.get(client)?.stdin?.end()
        const noodle = spawn("bun", [path("../src/app/cli.ts"), "serve"], {
          stdio: ["pipe", "pipe", "inherit"],
        })
        running.set(client, noodle)
        noodle.on("error", (error) =>
          server.config.logger.error(
            `Could not start noodle: ${error.message}`,
          ),
        )
        noodle.stdin.on("error", () => {}) // It stopped; "close" reports that.
        // Not node:readline, which also splits at U+2028 inside JSON strings.
        let rest = ""
        noodle.stdout.setEncoding("utf8").on("data", (chunk: string) => {
          rest += chunk
          if (!chunk.includes("\n")) return
          const lines = rest.split("\n")
          rest = lines.pop()!
          for (const line of lines) client.send("noodle:message", line)
        })
        noodle.on("close", () =>
          client.send("noodle:message", '{"event":"exit"}'),
        )
        // Closing stdin lets noodle cancel requests and finish saving history.
        client.socket.once("close", () => noodle.stdin.end())
      })
      server.ws.on("noodle:send", (message: string, client) => {
        running.get(client)?.stdin?.write(message + "\n")
      })
    },
  }
}

export default mergeConfig(
  base,
  defineConfig({
    plugins: [noodleBridge()],
    resolve: {
      alias: { "@tauri-apps/api/core": path("./src/backend/webShell.ts") },
    },
    // The desktop app's dev server can run at the same time.
    cacheDir: "node_modules/.vite-web",
    // Without CORS, pages on other ports cannot read the token that Vite's
    // WebSocket requires.
    server: { host: "localhost", port: 1421, cors: false },
  }),
)
