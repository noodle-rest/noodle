import { fileURLToPath } from "node:url"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // theme-data.ts imports terminal helpers that cannot load in a webview.
      "@opentui/core": fileURLToPath(
        new URL("./src/opentuiStub.ts", import.meta.url),
      ),
    },
  },
  server: { port: 1420, strictPort: true, fs: { allow: [".."] } },
})
