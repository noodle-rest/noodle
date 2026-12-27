import { fileURLToPath } from "node:url"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

const stub = fileURLToPath(
  new URL("./src/backend/hostStub.ts", import.meta.url),
)

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@opentui/core": stub,
      bun: stub,
      // sax only needs it for streams of its own.
      stream: stub,
      "node:net": stub,
      "node:crypto": stub,
      "node:util": stub,
      "@faker-js/faker": stub,
    },
  },
  // The content security policy blocks fonts that Vite would inline.
  build: { assetsInlineLimit: 0 },
  server: {
    port: 1420,
    strictPort: true,
    fs: { allow: [".."] },
    // Tauri adds its policy only to the built app. Without this, a link in a PDF
    // opens a website in the window.
    headers: { "Content-Security-Policy": "frame-src blob:" },
  },
})
