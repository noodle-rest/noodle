import { rm } from "node:fs/promises"

export default () =>
  rm(process.env.NOODLE_E2E_HOME!, {
    recursive: true,
    force: true,
    maxRetries: 5,
  })
