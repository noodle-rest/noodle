import { fileURLToPath } from "node:url"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

const stub = fileURLToPath(new URL("./src/hostStub.ts", import.meta.url))

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@opentui/core": stub, bun: stub, "node:net": stub } },
  server: { port: 1420, strictPort: true, fs: { allow: [".."] } },
})
