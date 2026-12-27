import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { defineConfig, devices } from "@playwright/test"

// noodle gets a home folder of its own, never the settings of the user. The
// workers read this file again and inherit the variable.
const home = (process.env.NOODLE_E2E_HOME ??= mkdtempSync(
  join(tmpdir(), "noodle-e2e-"),
))

const PORT = 1422 // `bun run gui:web` can run at the same time.

export default defineConfig({
  testDir: "e2e",
  // Not *.test.ts or *.spec.ts, which `bun test` would run.
  testMatch: "*.e2e.ts",
  globalTeardown: "./e2e/teardown.ts",
  // They share the home folder, and so config.yml.
  workers: 1,
  forbidOnly: !!process.env.CI,
  reporter: "list",
  // The machines of the workflow can be five times slower, such as with a large
  // picture. What never appears still fails.
  timeout: process.env.CI ? 90_000 : 30_000,
  expect: { timeout: process.env.CI ? 20_000 : 5000 },
  use: {
    ...devices["Desktop Safari"], // The engine of the window on macOS.
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    actionTimeout: 5000, // Everything is local, so a missing button fails soon.
  },
  webServer: {
    // Vite allows one server per project, unless it is told otherwise.
    command: `bun run dev:web --port ${PORT} --bypass-lock`,
    url: `http://localhost:${PORT}`,
    env: { HOME: home, USERPROFILE: home },
  },
})
