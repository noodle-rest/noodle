import { defineCommand } from "citty"
import { emitCommand } from "../commandResult"
import { formatImport } from "../humanOutput"

export default defineCommand({
  meta: {
    name: "import",
    description:
      "Import OpenAPI, Swagger, Postman, or Insomnia spec into collection files",
  },
  args: {
    source: {
      type: "positional",
      required: true,
      description: "Source spec file or http(s) URL (JSON or YAML)",
    },
    format: {
      type: "string",
      alias: "i",
      description:
        'Import format ("openapi", "swagger", "postman", "insomnia") — auto-detected if omitted',
    },
    output: {
      type: "string",
      alias: "o",
      default: "./collections",
      description: "Output directory",
    },
    "dry-run": {
      type: "boolean",
      default: false,
      description:
        "Show what the import would create, with its warnings, without writing files",
    },
    json: {
      type: "boolean",
      default: false,
      description: "Write one JSON result envelope to stdout",
    },
  },
  async run({ args }) {
    const { planImport, runImport } = await import("../import")
    const options = {
      source: args.source,
      format: args.format,
      outputDir: args.output,
      silent: true,
    }
    let error: string | undefined
    await emitCommand(
      args.json,
      async () => {
        if (!args["dry-run"]) return { data: await runImport(options) }
        const plan = await planImport(options)
        error = plan.error
        const { summary, paths, replaces, updates, conflicts } = plan
        const data = {
          dryRun: true,
          ...summary,
          paths,
          replaces,
          updates,
          conflicts,
        }
        return error ? { data, failed: true, errors: [error] } : { data }
      },
      (data) => formatImport({ ...data, error }),
    )
  },
})
