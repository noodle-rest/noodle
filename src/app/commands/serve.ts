import { defineCommand } from "citty"

export default defineCommand({
  meta: {
    name: "serve",
    description:
      "Serve collections to the Noodle desktop app over stdin and stdout",
    hidden: true,
  },
  async run() {
    const { runServe } = await import("../serve")
    await runServe()
  },
})
