import { defineCommand } from "citty"
import { parseArgs } from "node:util"
import { emitCommand, serializeCommandResult } from "../commandResult"
import { renderJUnitReport } from "../junitReport"
import {
  prepareResponseOutput,
  type PreparedResponseOutput,
} from "../../responseFile"
import {
  createRunProgressReporter,
  escapeTerminalControls,
  formatCollectionActivity,
  formatCollectionAudit,
  formatCollectionCreate,
  formatCollectionFormat,
  formatCollectionInspect,
  formatCollectionInit,
  formatCollectionList,
  formatCollectionRun,
  formatCollectionRunPreview,
  formatCookieClear,
  formatCookieList,
  formatEnvironmentSet,
  formatSecretDelete,
  formatSecretList,
  formatSecretSet,
  formatRequestCreate,
  formatRequestRun,
  formatWorkspaceAudit,
  formatWorkspaceList,
} from "../humanOutput"
import {
  collectionActivity,
  collectionAudit,
  collectionCreate,
  collectionFormat,
  collectionInit,
  collectionInspect,
  collectionList,
  collectionRun,
  previewCollectionRun,
  cookieClear,
  cookieList,
  environmentSet,
  secretDelete,
  secretList,
  secretSet,
  requestCreate,
  requestRun,
  workspaceAudit,
  workspaceList,
} from "../services"
import type { Method, SseEvent } from "../../schema"
import { takeSystemProxyFromEnv } from "../../proxy"
import { STREAM_RETAIN_LIMIT } from "../../executionBounds"
import type { BodyProgress } from "../../requests/send"

const jsonArg = {
  type: "boolean" as const,
  default: false,
  description: "Write one JSON result envelope to stdout",
}
const targetsArg = {
  type: "positional" as const,
  required: false as const,
  description: "Request IDs or folder paths ending in /",
}
const collectionArg = {
  type: "string" as const,
  default: "./collections",
  description: "Collection directory",
}
const methods: Method[] = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
]

// First SIGINT/SIGTERM cancels through the signal; a second one exits at once.
async function withCancellation<T>(
  run: (signal: AbortSignal, abort: () => void) => Promise<T>,
  beforeExit?: () => void,
): Promise<T> {
  const controller = new AbortController()
  const cancel = () => {
    if (controller.signal.aborted) {
      beforeExit?.()
      process.exit(130)
    }
    controller.abort()
  }
  process.on("SIGINT", cancel)
  process.on("SIGTERM", cancel)
  try {
    return await run(controller.signal, () => controller.abort())
  } finally {
    process.off("SIGINT", cancel)
    process.off("SIGTERM", cancel)
  }
}

// A closed stdout (EPIPE) stops the stream like a cancellation. Raw chunks to a
// terminal are decoded and control-escaped; pipes receive the original bytes.
export function createStreamWriter(
  onBrokenPipe: () => void,
  signal: AbortSignal,
) {
  let broken = false
  // A non-EPIPE stdout error that arrived asynchronously. The next write rethrows
  // it and the command reports it, so incomplete output never ends as a success.
  let failure: unknown
  const terminal = process.stdout.isTTY
    ? new TextDecoder("utf-8", { fatal: false })
    : undefined
  const isBrokenPipe = (error: unknown) =>
    (error as { code?: string } | null)?.code === "EPIPE"
  const fail = (error: unknown) => {
    if (!isBrokenPipe(error)) throw error
    if (!broken) {
      broken = true
      onBrokenPipe()
    }
  }
  const onError = (error: unknown) => {
    try {
      fail(error)
    } catch (other) {
      failure ??= other
    }
  }
  const out = (text: string) =>
    process.stdout.write(terminal ? escapeTerminalControls(text) : text)
  // Waits for stdout to drain so a slow reader pauses body reading instead of
  // buffering it. Cancellation also ends the wait, so a stalled reader cannot block it.
  const drained = () =>
    new Promise<void>((resolve) => {
      const done = () => {
        process.stdout.off("drain", done)
        process.stdout.off("close", done)
        process.stdout.off("error", done)
        signal.removeEventListener("abort", done)
        resolve()
      }
      process.stdout.on("drain", done)
      process.stdout.on("close", done)
      process.stdout.on("error", done)
      signal.addEventListener("abort", done)
      if (signal.aborted) done()
    })
  // Waits after each event a full stdout reports, so one large batch cannot
  // queue unbounded output for a stalled reader.
  const writeEvents = async (events: SseEvent[]) => {
    for (const event of events) {
      if (broken || signal.aborted) return
      if (failure) throw failure
      try {
        if (!out(`${JSON.stringify(event)}\n`)) await drained()
      } catch (error) {
        fail(error)
      }
    }
  }
  return {
    get broken() {
      return broken
    },
    get failure() {
      return failure
    },
    listen: () => process.stdout.on("error", onError),
    unlisten: () => process.stdout.off("error", onError),
    write(progress: BodyProgress): Promise<void> | undefined {
      if (broken) return
      if (failure) throw failure
      try {
        // JSON.stringify leaves C1 controls raw, so terminal lines are escaped too.
        if (progress.events) return writeEvents(progress.events)
        if (
          progress.chunk.byteLength &&
          !process.stdout.write(
            terminal
              ? escapeTerminalControls(
                  terminal.decode(progress.chunk, { stream: true }),
                )
              : progress.chunk,
          )
        )
          return drained()
      } catch (error) {
        fail(error)
      }
    },
    // Writes a trailing incomplete UTF-8 sequence that the terminal decoder
    // still holds, then waits for the write callback: stdout handles writes in
    // order, so a late EPIPE or write error arrives while onError still listens.
    // A cancelled run skips the flush, and cancellation ends the wait, because
    // a stalled reader would never call back.
    async finish() {
      if (failure || broken || signal.aborted) return
      const tail = terminal?.decode()
      await new Promise<void>((resolve) => {
        const done = () => {
          signal.removeEventListener("abort", done)
          resolve()
        }
        signal.addEventListener("abort", done)
        try {
          process.stdout.write(
            tail ? escapeTerminalControls(tail) : "",
            (error) => {
              if (error) onError(error)
              done()
            },
          )
        } catch (error) {
          onError(error)
          done()
        }
      })
    },
  }
}

// Bytes can stay queued in stdout after a stream run ends. A reader that closes
// or fails later then sets the exit code instead of crashing the process.
export function reportLateStdoutErrors(): () => void {
  const onError = (error: unknown) => {
    const brokenPipe = (error as { code?: string } | null)?.code === "EPIPE"
    if (!brokenPipe)
      process.stderr.write(
        `error: ${error instanceof Error ? error.message : String(error)}\n`,
      )
    // An exit code the run already set is more specific; keep it.
    if (!process.exitCode) process.exitCode = brokenPipe ? 141 : 1
  }
  process.stdout.on("error", onError)
  return () => process.stdout.off("error", onError)
}

async function readSecretInput(fromStdin: boolean): Promise<string> {
  if (fromStdin) {
    const value = await Bun.stdin.text()
    return value.replace(/\r?\n$/, "")
  }
  if (!process.stdin.isTTY || !process.stderr.isTTY) {
    throw new Error("secret input requires a TTY; use --stdin for automation")
  }
  process.stderr.write("Secret value: ")
  return new Promise((resolve, reject) => {
    const input = process.stdin
    const wasRaw = input.isRaw
    let value = ""
    const cleanup = () => {
      input.off("data", onData)
      input.setRawMode?.(Boolean(wasRaw))
      input.pause()
    }
    const onData = (chunk: Buffer | string) => {
      const text = chunk.toString()
      for (const char of text) {
        if (char === "\u0003") {
          cleanup()
          process.stderr.write("\n")
          reject(new Error("secret input cancelled"))
          return
        }
        if (char === "\r" || char === "\n") {
          cleanup()
          process.stderr.write("\n")
          resolve(value)
          return
        }
        if (char === "\u007f" || char === "\b") {
          if (value) {
            value = [...value].slice(0, -1).join("")
            process.stderr.write("\b \b")
          }
          continue
        }
        if (char >= " ") {
          value += char
          process.stderr.write("•")
        }
      }
    }
    input.setRawMode?.(true)
    input.resume()
    input.on("data", onData)
  })
}

const workspace = defineCommand({
  meta: { name: "workspace", description: "Manage registered collections" },
  subCommands: {
    list: defineCommand({
      meta: { name: "list", description: "List registered collections" },
      args: { json: jsonArg },
      run: ({ args }) =>
        emitCommand(
          args.json,
          async () => ({ data: await workspaceList() }),
          formatWorkspaceList,
        ),
    }),
    audit: defineCommand({
      meta: { name: "audit", description: "Validate registered collections" },
      args: { fix: { type: "boolean", default: false }, json: jsonArg },
      run: ({ args }) =>
        emitCommand(
          args.json,
          async () => {
            const data = await workspaceAudit(args.fix)
            return { data, failed: !data.valid }
          },
          formatWorkspaceAudit,
        ),
    }),
  },
})
const collection = defineCommand({
  meta: {
    name: "collection",
    description: "Create, inspect, audit, and run collections",
  },
  subCommands: {
    create: defineCommand({
      meta: {
        name: "create",
        description: "Create and register a starter collection",
      },
      args: {
        name: { type: "positional", required: true },
        output: { type: "string", alias: "o", default: "." },
        json: jsonArg,
      },
      run: ({ args }) =>
        emitCommand(
          args.json,
          async () => ({
            data: await collectionCreate(args.name, args.output),
          }),
          formatCollectionCreate,
        ),
    }),
    init: defineCommand({
      meta: {
        name: "init",
        description: "Initialize an existing directory as a collection",
      },
      args: {
        path: { type: "positional", required: true },
        json: jsonArg,
      },
      run: ({ args }) =>
        emitCommand(
          args.json,
          async () => ({ data: await collectionInit(args.path) }),
          formatCollectionInit,
        ),
    }),
    list: defineCommand({
      meta: { name: "list", description: "Print a collection tree" },
      args: { path: { type: "positional", required: true }, json: jsonArg },
      run: ({ args }) =>
        emitCommand(
          args.json,
          async () => ({
            data: await collectionList(args.path),
          }),
          formatCollectionList,
        ),
    }),
    inspect: defineCommand({
      meta: { name: "inspect", description: "Inspect a collection" },
      args: { path: { type: "positional", required: true }, json: jsonArg },
      run: ({ args }) =>
        emitCommand(
          args.json,
          async () => ({
            data: await collectionInspect(args.path),
          }),
          formatCollectionInspect,
        ),
    }),
    activity: defineCommand({
      meta: {
        name: "activity",
        description: "Show saved results, times, and recent failures",
      },
      args: {
        path: { type: "positional", required: true },
        "targets...": targetsArg,
        env: { type: "string", alias: "e" },
        json: jsonArg,
      },
      run: ({ args }) =>
        emitCommand(
          args.json,
          async () => ({
            data: await collectionActivity(
              args.path,
              args._.slice(1),
              args.env,
            ),
          }),
          formatCollectionActivity,
        ),
    }),
    format: defineCommand({
      meta: {
        name: "format",
        description: "Canonicalize request YAML and pretty-print JSON bodies",
      },
      args: { path: { type: "positional", required: true }, json: jsonArg },
      run: ({ args }) =>
        emitCommand(
          args.json,
          async () => ({ data: await collectionFormat(args.path) }),
          formatCollectionFormat,
        ),
    }),
    audit: defineCommand({
      meta: { name: "audit", description: "Validate all collection files" },
      args: {
        path: { type: "positional", required: true },
        fix: { type: "boolean", default: false },
        json: jsonArg,
      },
      run: ({ args }) =>
        emitCommand(
          args.json,
          async () => {
            const data = await collectionAudit(args.path, args.fix)
            return { data, failed: !data.valid }
          },
          formatCollectionAudit,
        ),
    }),
    run: defineCommand({
      meta: {
        name: "run",
        description: "Run selected requests or every request in a collection",
      },
      args: {
        path: { type: "positional", required: true },
        "targets...": targetsArg,
        env: { type: "string", alias: "e" },
        tag: {
          type: "string",
          description: "Require this tag (repeatable; all must match)",
        },
        "exclude-tag": {
          type: "string",
          description: "Exclude this tag (repeatable; any match excludes)",
        },
        "fail-fast": {
          type: "boolean",
          default: false,
          description: "Stop after the first failed request",
        },
        "dry-run": {
          type: "boolean",
          default: false,
          description:
            "Preview request order, hooks, and iteration counts without sending requests",
        },
        delay: {
          type: "string",
          default: "0",
          description: "Milliseconds to wait between requests",
        },
        data: {
          type: "string",
          description:
            "CSV or JSON iteration data file (relative to the current directory)",
        },
        reporter: {
          type: "string",
          description:
            "Report format: junit (requires --output; conflicts with --json)",
        },
        output: {
          type: "string",
          alias: "o",
          description:
            "Save a JSON or JUnit report to a new file; stdout is unchanged",
        },
        noproxy: { type: "boolean", default: false },
        insecure: { type: "boolean", default: false },
        json: jsonArg,
      },
      run: async ({ args, rawArgs }) => {
        const { values } = parseArgs({
          args: rawArgs,
          options: {
            tag: { type: "string", multiple: true },
            "exclude-tag": { type: "string", multiple: true },
          },
          allowPositionals: true,
          strict: false,
        })
        const selection = {
          environmentName: args.env,
          targets: args._.slice(1),
          includeTags: (values.tag ?? []) as string[],
          excludeTags: (values["exclude-tag"] ?? []) as string[],
          delayMs: args.delay.trim() === "" ? Number.NaN : Number(args.delay),
          dataPath: args.data,
        }
        if (args["dry-run"]) {
          return emitCommand(
            args.json,
            async () => {
              if (args.output !== undefined || args.reporter !== undefined)
                throw new Error(
                  "--dry-run cannot be combined with --output or --reporter",
                )
              return { data: await previewCollectionRun(args.path, selection) }
            },
            formatCollectionRunPreview,
            2,
          )
        }
        let output: PreparedResponseOutput | undefined
        try {
          if (args.reporter !== undefined && args.reporter !== "junit")
            throw new Error("reporter must be junit")
          if (args.reporter && args.json)
            throw new Error("--reporter and --json cannot be combined")
          if (args.reporter && args.output === undefined)
            throw new Error("--reporter junit requires --output")
          if (args.output !== undefined) {
            if (!args.json && !args.reporter)
              throw new Error("--output requires --json or --reporter junit")
            output = await prepareResponseOutput(args.output, { atomic: true })
          }
        } catch (error) {
          return emitCommand(
            args.json,
            async () => {
              throw error
            },
            undefined,
            2,
          )
        }
        return emitCommand(
          args.json,
          async () => {
            const progress = args.json ? undefined : createRunProgressReporter()
            try {
              // The report is saved while the signal handlers are installed, so a
              // first Ctrl-C during the write cannot end the process before it publishes.
              return await withCancellation(
                async (signal) => {
                  const data = await collectionRun(
                    args.path,
                    selection.environmentName,
                    progress?.update,
                    args.noproxy,
                    takeSystemProxyFromEnv(),
                    args.insecure,
                    selection.targets,
                    selection.includeTags,
                    selection.excludeTags,
                    args["fail-fast"],
                    undefined,
                    selection.delayMs,
                    selection.dataPath,
                    false,
                    { signal },
                  )
                  const result = {
                    data,
                    failed: data.failed,
                    ...(data.cancelled
                      ? { errors: ["Collection run cancelled"], exitCode: 130 }
                      : {}),
                    ...(data.failure
                      ? {
                          errors: [data.failure.message],
                          exitCode: 2,
                        }
                      : {}),
                  }
                  if (output) {
                    try {
                      await output.save(
                        new TextEncoder().encode(
                          args.json
                            ? serializeCommandResult(result)
                            : renderJUnitReport(data),
                        ),
                      )
                    } catch {
                      const message = "Unable to write collection report"
                      result.errors = [
                        ...(result.failed
                          ? (result.errors ?? ["command failed"])
                          : []),
                        message,
                      ]
                      result.failed = true
                      result.exitCode ??= 1
                      if (!args.json) {
                        progress?.finish()
                        process.stderr.write(`error: ${message}\n`)
                      }
                    }
                  }
                  return result
                },
                () => progress?.finish(),
              )
            } finally {
              progress?.finish()
              await output?.close()
            }
          },
          formatCollectionRun,
        )
      },
    }),
  },
})
const request = defineCommand({
  meta: { name: "request", description: "Create and run requests" },
  subCommands: {
    create: defineCommand({
      meta: { name: "create", description: "Create a request" },
      args: {
        id: { type: "positional", required: true },
        url: { type: "string", required: true },
        method: { type: "string", default: "GET" },
        collection: collectionArg,
        json: jsonArg,
      },
      run: ({ args }) =>
        emitCommand(
          args.json,
          async () => {
            if (!methods.includes(args.method as Method))
              throw new Error(`invalid HTTP method "${args.method}"`)
            return {
              data: await requestCreate(
                args.id,
                args.url,
                args.method as Method,
                args.collection,
              ),
            }
          },
          formatRequestCreate,
        ),
    }),
    run: defineCommand({
      meta: { name: "run", description: "Run one request" },
      args: {
        id: { type: "positional", required: true },
        collection: collectionArg,
        env: { type: "string", alias: "e" },
        noproxy: { type: "boolean", default: false },
        insecure: { type: "boolean", default: false },
        output: {
          type: "string",
          alias: "o",
          description: "Save the original response body to a new file",
        },
        body: {
          type: "boolean",
          default: false,
          description: "Include the redacted response body in human output",
        },
        headers: {
          type: "boolean",
          default: false,
          description: "Include redacted response headers in human output",
        },
        cookies: {
          type: "boolean",
          default: false,
          description: "Include redacted response cookies in human output",
        },
        stream: {
          type: "boolean",
          default: false,
          description:
            "Write the response body to stdout as it arrives (NDJSON events for SSE)",
        },
        json: jsonArg,
      },
      run: ({ args }) => {
        // Stream mode owns stdout, so the other output options cannot apply.
        if (
          args.stream &&
          (args.json ||
            args.output !== undefined ||
            args.body ||
            args.headers ||
            args.cookies)
        )
          return emitCommand(
            args.json,
            async () => {
              throw new Error(
                "--stream cannot be combined with --json, --output, --body, --headers, or --cookies",
              )
            },
            undefined,
            2,
          )
        let exitNow = false
        return emitCommand(
          args.json,
          async () => {
            const progress =
              args.json || args.stream ? undefined : createRunProgressReporter()
            let stream: ReturnType<typeof createStreamWriter> | undefined
            let flushCancelled = false
            let transportFailed = false
            try {
              const data = await withCancellation(
                async (signal, abort) => {
                  if (args.stream) {
                    stream = createStreamWriter(abort, signal)
                    stream.listen()
                  }
                  const result = await requestRun(
                    args.id,
                    args.collection,
                    args.env,
                    progress?.update,
                    args.noproxy,
                    takeSystemProxyFromEnv(),
                    args.insecure,
                    args.output,
                    {
                      signal,
                      ...(stream && {
                        stream: {
                          onBodyProgress: stream.write,
                          maxStreamBytes: STREAM_RETAIN_LIMIT,
                        },
                      }),
                    },
                  )
                  // A timeout does not abort the signal, so after a transport
                  // failure the flush waits at most 1 s; then the run exits failed.
                  transportFailed =
                    stream !== undefined &&
                    result.result.failureCategories.includes("transport")
                  // The flush runs while the signal handlers are installed.
                  await (transportFailed
                    ? Promise.race([stream?.finish(), Bun.sleep(1000)])
                    : stream?.finish())
                  // In stream mode, Ctrl-C after the body ends still stops the output.
                  flushCancelled =
                    stream !== undefined &&
                    signal.aborted &&
                    !result.result.cancelled
                  return result
                },
                () => progress?.finish(),
              )
              // A reader can close, or stdout can fail, after the body completed.
              const closed = stream?.broken === true
              const writeError =
                stream?.failure === undefined
                  ? undefined
                  : stream.failure instanceof Error
                    ? stream.failure.message
                    : String(stream.failure)
              // Stream mode keeps stdout for the body; diagnostics go to stderr.
              if (stream && data.failed && !data.result.cancelled)
                process.stderr.write(`${formatRequestRun(data)}\n`)
              const cancelled = data.result.cancelled || flushCancelled
              // Queued stdout bytes would keep the process alive for a stalled
              // reader, so a cancelled or broken stream exits after reporting.
              exitNow =
                stream !== undefined &&
                (cancelled ||
                  closed ||
                  transportFailed ||
                  writeError !== undefined)
              return {
                data,
                failed:
                  data.failed ||
                  cancelled ||
                  closed ||
                  writeError !== undefined,
                ...(cancelled || closed
                  ? {
                      // A closed reader also aborts the request, so it is named first.
                      errors: [
                        closed
                          ? "stdout closed during --stream"
                          : "Request cancelled",
                      ],
                      // 141 follows the SIGPIPE convention for a closed reader.
                      exitCode: closed ? 141 : 130,
                    }
                  : writeError
                    ? { errors: [writeError] }
                    : {}),
              }
            } finally {
              stream?.unlisten()
              if (stream) reportLateStdoutErrors()
              progress?.finish()
            }
          },
          (data) => (args.stream ? undefined : formatRequestRun(data, args)),
          2,
        ).then(() => {
          if (exitNow) process.exit()
        })
      },
    }),
  },
})
const environment = defineCommand({
  meta: { name: "environment", description: "Manage environment variables" },
  subCommands: {
    set: defineCommand({
      meta: { name: "set", description: "Set an environment variable" },
      args: {
        key: { type: "positional", required: true },
        value: { type: "positional", required: true },
        env: { type: "string", required: true },
        collection: collectionArg,
        json: jsonArg,
      },
      run: ({ args }) =>
        emitCommand(
          args.json,
          async () => ({
            data: await environmentSet(
              args.key,
              args.value,
              args.env,
              args.collection,
            ),
          }),
          formatEnvironmentSet,
        ),
    }),
  },
})
const secret = defineCommand({
  meta: { name: "secret", description: "Manage secure environment values" },
  subCommands: {
    set: defineCommand({
      meta: { name: "set", description: "Store or replace a secret value" },
      args: {
        key: { type: "positional", required: true },
        env: { type: "string", required: true },
        collection: collectionArg,
        stdin: {
          type: "boolean",
          default: false,
          description: "Read the secret value from stdin",
        },
        json: jsonArg,
      },
      run: ({ args }) =>
        emitCommand(
          args.json,
          async () => ({
            data: await secretSet(
              args.key,
              await readSecretInput(args.stdin),
              args.env,
              args.collection,
            ),
          }),
          formatSecretSet,
        ),
    }),
    list: defineCommand({
      meta: { name: "list", description: "List secret names and status" },
      args: {
        env: { type: "string", required: true },
        collection: collectionArg,
        json: jsonArg,
      },
      run: ({ args }) =>
        emitCommand(
          args.json,
          async () => ({ data: await secretList(args.env, args.collection) }),
          formatSecretList,
        ),
    }),
    delete: defineCommand({
      meta: { name: "delete", description: "Remove a local secret value" },
      args: {
        key: { type: "positional", required: true },
        env: { type: "string", required: true },
        collection: collectionArg,
        json: jsonArg,
      },
      run: ({ args }) =>
        emitCommand(
          args.json,
          async () => ({
            data: await secretDelete(args.key, args.env, args.collection),
          }),
          formatSecretDelete,
        ),
    }),
  },
})

const cookie = defineCommand({
  meta: {
    name: "cookie",
    description: "Inspect and clear the collection cookie jar",
  },
  subCommands: {
    list: defineCommand({
      meta: { name: "list", description: "Print every cookie in the jar" },
      args: { collection: collectionArg, json: jsonArg },
      run: ({ args }) =>
        emitCommand(
          args.json,
          async () => ({ data: await cookieList(args.collection) }),
          formatCookieList,
        ),
    }),
    clear: defineCommand({
      meta: { name: "clear", description: "Remove every cookie from the jar" },
      args: { collection: collectionArg, json: jsonArg },
      run: ({ args }) =>
        emitCommand(
          args.json,
          async () => ({ data: await cookieClear(args.collection) }),
          formatCookieClear,
        ),
    }),
  },
})
export { workspace, collection, request, environment, secret, cookie }
