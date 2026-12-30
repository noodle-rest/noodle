import { existsSync } from "node:fs"
import { homedir } from "node:os"
import { randomUUID } from "node:crypto"
import { gzip, gunzip } from "node:zlib"
import { promisify } from "node:util"
import {
  chmod,
  copyFile,
  mkdir,
  readFile,
  readdir,
  rm,
  rmdir,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises"
import { basename, dirname, join, relative } from "node:path"
import * as yaml from "../yaml"
import type { ParamEntry, TimelineBodyRef, TimelineEntry } from "../schema"
import { acquireFileLock } from "../fileLock"
import { entryFileName } from "../format"
import { replaceFile } from "../replaceFile"
import { prepareResponseOutput } from "../responseFile"
import { validateId } from "../requestId"

export const DEFAULT_TIMELINE_MAX_ENTRIES = 50
import {
  INLINE_BODY_LIMIT,
  byteSize,
  boundedExecutionResults,
} from "../executionBounds"
const gzipAsync = promisify(gzip)
const gunzipAsync = promisify(gunzip)
const timelineLocks = new Map<string, Promise<void>>()
type Rename = { colDir: string; from: string; to: string; at: number }
// Renames in this session, oldest first, for sends that were still running.
const renames: Rename[] = []
const environmentRenames: Rename[] = []

function withTimelineLock<T>(
  colDir: string,
  operation: () => Promise<T>,
): Promise<T> {
  const previous = timelineLocks.get(colDir) ?? Promise.resolve()
  const current = previous.then(operation)
  const tail = current.then(
    () => {},
    () => {},
  )
  timelineLocks.set(colDir, tail)
  return current.finally(() => {
    if (timelineLocks.get(colDir) === tail) timelineLocks.delete(colDir)
  })
}

/** Waits for history that is still being written, so a quit does not cut it off. */
export async function flushTimelines(): Promise<void> {
  await Promise.all(timelineLocks.values())
}

export async function getDownloadsDir(): Promise<string> {
  if (process.env.NOODLE_DOWNLOADS_DIR) {
    return process.env.NOODLE_DOWNLOADS_DIR
  }
  const home = homedir()
  if (process.platform === "linux") {
    if (process.env.XDG_DOWNLOAD_DIR) {
      return process.env.XDG_DOWNLOAD_DIR.replace("$HOME", home)
    }
    try {
      const userDirs = await readFile(
        join(home, ".config", "user-dirs.dirs"),
        "utf8",
      )
      const match = userDirs.match(/^XDG_DOWNLOAD_DIR="?([^"\n]+)"?/m)
      if (match && match[1]) {
        return match[1].replace("$HOME", home)
      }
    } catch {
      // Fallback if user-dirs.dirs doesn't exist
    }
  }
  return join(home, "Downloads")
}

function timelineDir(colDir: string): string {
  return join(colDir, ".timeline")
}

function timelinePath(colDir: string, reqId: string): string {
  return join(timelineDir(colDir), `${reqId}.yml`)
}

/** Request IDs have no hidden segments, so this is never a request's history. */
function runsDir(colDir: string): string {
  return join(timelineDir(colDir), ".runs")
}

function runsPath(colDir: string, reqId: string): string {
  return join(runsDir(colDir), `${reqId}.yml`)
}

function bodyDir(colDir: string, reqId: string): string {
  return `${timelinePath(colDir, reqId)}.bodies`
}

function bodyFile(entryId: string, kind: "request" | "response"): string {
  return `${entryId}-${kind}.gz`
}

function isSafeBodyFile(file: string): boolean {
  return (
    basename(file) === file && /^[a-f0-9-]+-(request|response)\.gz$/i.test(file)
  )
}

function migrateParams(params: unknown): ParamEntry[] {
  if (params === undefined || params === null) return []
  if (Array.isArray(params)) return params as ParamEntry[]
  if (typeof params === "object") {
    const out: ParamEntry[] = []
    for (const [k, v] of Object.entries(params as Record<string, unknown>)) {
      if (typeof v === "string") {
        out.push({ name: k, value: v, enabled: true })
      } else if (typeof v === "object" && v !== null && !Array.isArray(v)) {
        const obj = v as Record<string, unknown>
        const enabled = obj.enabled === undefined ? true : Boolean(obj.enabled)
        out.push({ name: k, value: String(obj.value ?? ""), enabled })
      }
    }
    return out
  }
  return []
}

function migrateEntry(entry: Record<string, unknown>): TimelineEntry {
  const req = (entry.request ?? {}) as Record<string, unknown>
  const response = entry.response as Record<string, unknown> | undefined
  const responseBody =
    typeof response?.body === "string" ? response.body : undefined
  return {
    ...entry,
    request: {
      ...req,
      params: migrateParams(req.params),
    },
    response: response
      ? {
          ...response,
          bodyTruncated:
            response.bodyTruncated === true ||
            (responseBody?.length === INLINE_BODY_LIMIT &&
              typeof response.size === "number" &&
              response.size > INLINE_BODY_LIMIT &&
              response.bodyRef === undefined)
              ? true
              : undefined,
        }
      : undefined,
  } as TimelineEntry
}

function parseTimeline(raw: string): TimelineEntry[] {
  const data = yaml.load(raw)
  if (data === undefined || data === null) return []
  if (!Array.isArray(data)) throw new Error("timeline is not a list")
  return (data as Record<string, unknown>[]).map(migrateEntry)
}

async function readTimelineEntries(
  colDir: string,
  reqId: string,
): Promise<TimelineEntry[]> {
  try {
    const raw = await readFile(timelinePath(colDir, reqId), "utf8")
    return parseTimeline(raw)
  } catch {
    return []
  }
}

async function writeBody(
  colDir: string,
  reqId: string,
  entryId: string,
  kind: "request" | "response",
  body: string,
): Promise<TimelineBodyRef> {
  const file = bodyFile(entryId, kind)
  const dir = bodyDir(colDir, reqId)
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, file), await gzipAsync(Buffer.from(body, "utf8")))
  return { file, encoding: "gzip", size: byteSize(body) }
}

async function removeBody(
  colDir: string,
  reqId: string,
  ref: TimelineBodyRef | undefined,
): Promise<void> {
  if (!ref || !isSafeBodyFile(ref.file)) return
  await unlink(join(bodyDir(colDir, reqId), ref.file)).catch(() => {})
}

// A folder can have the name of a body directory, so only body files are touched.
async function listBodies(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir, { withFileTypes: true }))
      .filter((entry) => entry.isFile() && isSafeBodyFile(entry.name))
      .map((entry) => entry.name)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return []
    throw e
  }
}

async function removeBodies(dir: string): Promise<void> {
  for (const file of await listBodies(dir)) await unlink(join(dir, file))
  await rmdir(dir).catch(() => {})
}

async function removeEntryBodies(
  colDir: string,
  reqId: string,
  entry: TimelineEntry,
): Promise<void> {
  await Promise.all([
    removeBody(colDir, reqId, entry.request.bodyRef),
    removeBody(colDir, reqId, entry.response?.bodyRef),
  ])
}

async function persistBodies(
  colDir: string,
  reqId: string,
  source: TimelineEntry,
): Promise<{ entry: TimelineEntry; refs: TimelineBodyRef[] }> {
  const id = source.id ?? randomUUID()
  const entry: TimelineEntry = {
    ...source,
    id,
    ...boundedExecutionResults(source),
    request: { ...source.request },
    response: source.response ? { ...source.response } : undefined,
  }
  const refs: TimelineBodyRef[] = []

  try {
    if (
      entry.request.body &&
      byteSize(entry.request.body) > INLINE_BODY_LIMIT
    ) {
      const ref = await writeBody(
        colDir,
        reqId,
        id,
        "request",
        entry.request.body,
      )
      entry.request.bodyRef = ref
      entry.request.body = undefined
      refs.push(ref)
    }
    if (
      entry.response?.body &&
      byteSize(entry.response.body) > INLINE_BODY_LIMIT
    ) {
      const ref = await writeBody(
        colDir,
        reqId,
        id,
        "response",
        entry.response.body,
      )
      entry.response.bodyRef = ref
      entry.response.body = undefined
      refs.push(ref)
    }
  } catch (e) {
    await Promise.all(refs.map((ref) => removeBody(colDir, reqId, ref)))
    throw e
  }
  return { entry, refs }
}

/** Replaces a history file whole, with the permissions of `source`. */
async function replaceTimeline(
  path: string,
  entries: TimelineEntry[] | ActivityRun[],
  source = path,
): Promise<void> {
  const temporary = `${path}.${randomUUID()}.tmp`
  try {
    const mode = await stat(source).then(
      (file) => file.mode,
      (e: NodeJS.ErrnoException) => {
        if (e.code === "ENOENT") return 0o600
        throw e
      },
    )
    await writeFile(temporary, yaml.dump(entries), {
      encoding: "utf8",
      mode: 0o600,
    })
    await chmod(temporary, mode & 0o777)
    await replaceFile(temporary, path)
  } catch (e) {
    await rm(temporary, { force: true }).catch(() => {})
    throw e
  }
}

// Old paths of failed moves. Their history belongs to a request that still exists.
// shortcut: lost on exit, persist it if renaming back after a restart matters
const keptHistory = new Set<string>()

export async function loadTimeline(
  colDir: string,
  reqId: string,
): Promise<TimelineEntry[]> {
  try {
    const raw = await readFile(timelinePath(colDir, reqId), "utf8")
    return parseTimeline(raw)
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return []
    throw new Error(
      `filestore.loadTimeline: failed to load timeline for ${reqId}`,
      { cause: e },
    )
  }
}

/** The status of the last send that ended, 0 when it got no response, or nothing. */
export async function loadLastStatus(
  colDir: string,
  reqId: string,
): Promise<number | undefined> {
  const path = timelinePath(colDir, reqId)
  const raw = await readFile(path, "utf8").catch(() => "")
  // Only the first entries are read: the others can be long.
  for (const text of raw.split(/^(?=- )/m))
    try {
      const [entry] = parseTimeline(text)
      // The file can come from someone else.
      const status: unknown = entry?.response?.status
      if (entry?.response)
        return Number.isInteger(status) ? (status as number) : undefined
      if (entry?.error && !entry.cancelled) return 0
    } catch {
      return
    }
}

export async function loadTimelineBody(
  colDir: string,
  reqId: string,
  ref: TimelineBodyRef,
): Promise<string> {
  if (!isSafeBodyFile(ref.file)) {
    throw new Error("filestore.loadTimelineBody: invalid body reference")
  }
  try {
    const compressed = await readFile(join(bodyDir(colDir, reqId), ref.file))
    return (await gunzipAsync(compressed)).toString("utf8")
  } catch (e) {
    throw new Error(
      "filestore.loadTimelineBody: failed to load timeline body",
      {
        cause: e,
      },
    )
  }
}

/** An entry as YAML that stands alone, so saved bodies move into it. */
export async function timelineEntryText(
  colDir: string,
  entry: TimelineEntry,
): Promise<string> {
  const withBody = async <
    T extends { body?: string; bodyRef?: TimelineBodyRef },
  >(
    part: T,
  ): Promise<T> => {
    const { bodyRef, ...rest } = part
    return bodyRef
      ? {
          ...(rest as T),
          body: await loadTimelineBody(colDir, entry.request.id, bodyRef),
        }
      : part
  }
  return yaml.dump({
    ...entry,
    request: await withBody(entry.request),
    response: entry.response && (await withBody(entry.response)),
  } satisfies TimelineEntry)
}

/** Writes an entry with both bodies to a new file in the Downloads folder. */
export async function exportTimelineEntry(
  colDir: string,
  entry: TimelineEntry,
): Promise<string> {
  const text = await timelineEntryText(colDir, entry)
  const output = await prepareResponseOutput(
    join(
      await getDownloadsDir(),
      entryFileName(entry.request.id, entry.timestamp),
    ),
    { unique: true },
  )
  try {
    return await output.save(new TextEncoder().encode(text))
  } finally {
    await output.close()
  }
}

/** Follows the renames that happened after a send started. */
function currentName(
  history: Rename[],
  colDir: string,
  sentName: string,
  sentAt: number,
): string {
  let name = sentName
  for (const rename of history)
    if (rename.colDir === colDir && rename.from === name && rename.at >= sentAt)
      name = rename.to
  return name
}

export async function saveTimelineEntry(
  colDir: string,
  sentId: string,
  sent: TimelineEntry,
  maxEntries = DEFAULT_TIMELINE_MAX_ENTRIES,
  sentAt = Infinity,
): Promise<TimelineEntry> {
  return withTimelineLock(colDir, async () => {
    const reqId = currentName(renames, colDir, sentId, sentAt)
    const entry = { ...sent, request: { ...sent.request, id: reqId } }
    if (sent.envName !== undefined)
      entry.envName = currentName(
        environmentRenames,
        colDir,
        sent.envName,
        sentAt,
      )
    const filePath = timelinePath(colDir, reqId)
    await mkdir(dirname(filePath), { recursive: true })
    const { entry: persisted, refs } = await persistBodies(colDir, reqId, entry)
    const current = await readTimelineEntries(colDir, reqId)
    const next = [persisted, ...current]
    const evicted = next.splice(maxEntries)

    try {
      await writeFile(filePath, yaml.dump(next), "utf8")
    } catch (e) {
      await Promise.all(refs.map((ref) => removeBody(colDir, reqId, ref)))
      throw new Error(
        "filestore.saveTimelineEntry: failed to save timeline entry",
        {
          cause: e,
        },
      )
    }

    await Promise.all(
      evicted.map((old) => removeEntryBodies(colDir, reqId, old)),
    )
    return persisted
  })
}

/** What one request did in one Runner or CLI run, all data rows together. */
export interface ActivityRun {
  id: string
  timestamp: number
  source: "runner" | "cli"
  envName?: string
  sent: number
  failed: number
  typicalMs?: number
  slowestMs?: number
  /** The first failure, redacted. */
  reason?: string
}

/** CLI commands save runs too, so other processes have to wait as well. */
function withRunsLock(
  colDir: string,
  operation: () => Promise<void>,
  onlyExisting = false,
): Promise<void> {
  return withTimelineLock(colDir, async () => {
    // Checked here, after the saves that wait before this operation.
    if (onlyExisting && !existsSync(runsDir(colDir))) return
    const lock = await acquireFileLock(runsDir(colDir), {
      // Short, because manual history and a quit wait for it too.
      lockTimeoutMs: 2000,
      minBackoffMs: 10,
      maxBackoffMs: 50,
      recoverDeadOwner: true,
    })
    try {
      await operation()
    } finally {
      await lock.release()
    }
  })
}

/** Waits for all operations, so that one failure does not stop the others. */
async function settleAll(operations: Promise<unknown>[]): Promise<void> {
  const results = await Promise.allSettled(operations)
  const failed = results.find((result) => result.status === "rejected")
  if (failed) throw failed.reason
}

async function readRuns(path: string): Promise<ActivityRun[]> {
  let raw: string
  try {
    raw = await readFile(path, "utf8")
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return []
    throw e
  }
  const data = yaml.load(raw)
  if (!Array.isArray(data) || data.some((run) => !(run instanceof Object)))
    throw new Error("run history is not a list of runs")
  return data as ActivityRun[]
}

export function loadRuns(
  colDir: string,
  reqId: string,
): Promise<ActivityRun[]> {
  return readRuns(runsPath(colDir, reqId))
}

/** `startedAt` finds the current names of what was renamed during the run. */
export function saveRuns(
  colDir: string,
  runs: [reqId: string, run: ActivityRun][],
  maxEntries: number,
  startedAt: number,
): Promise<void> {
  return withRunsLock(colDir, () =>
    settleAll(
      runs.map(async ([reqId, run]) => {
        const path = runsPath(
          colDir,
          currentName(renames, colDir, reqId, startedAt),
        )
        const envName =
          run.envName &&
          currentName(environmentRenames, colDir, run.envName, startedAt)
        const saved = await readRuns(path).catch(() => [])
        await mkdir(dirname(path), { recursive: true })
        await replaceTimeline(
          path,
          // A long run can save after a newer one.
          [{ ...run, ...(envName && { envName }) }, ...saved]
            .sort((a, b) => b.timestamp - a.timestamp)
            .slice(0, maxEntries),
        )
      }),
    ),
  )
}

async function moveRuns(
  colDir: string,
  fromId: string,
  toId: string,
): Promise<void> {
  const from = runsPath(colDir, fromId)
  const to = runsPath(colDir, toId)
  try {
    await withRunsLock(
      colDir,
      async () => {
        const kept = keptHistory.has(to)
        // Removed first, so a failed move never shows another request's runs.
        if (!kept) await rm(to, { force: true })
        if (existsSync(from)) {
          if (kept)
            throw new Error("the new ID holds runs kept by a failed move")
          await mkdir(dirname(to), { recursive: true })
          await replaceFile(from, to)
        }
        keptHistory.delete(to)
      },
      true,
    )
  } catch (e) {
    keptHistory.add(from)
    throw e
  }
}

/** Rewrites the run files for which `change` does not return null. */
async function updateRuns(
  colDir: string,
  read: typeof readRuns,
  change: (runs: ActivityRun[]) => ActivityRun[] | null,
): Promise<void> {
  await withRunsLock(
    colDir,
    async () => {
      const paths = await collectTimelineFiles(runsDir(colDir))
      await settleAll(
        paths.map(async (path) => {
          const changed = change(await read(path))
          if (changed) await replaceTimeline(path, changed)
        }),
      )
    },
    true,
  )
}

/** Moves the history and the runs of a renamed request. */
export async function moveTimeline(
  colDir: string,
  fromId: string,
  toId: string,
): Promise<void> {
  validateId(fromId)
  validateId(toId)
  await settleAll([
    moveEntries(colDir, fromId, toId),
    moveRuns(colDir, fromId, toId),
  ])
}

/**
 * Moves a renamed request's history, replacing any history left at the new ID.
 * The old files are removed last, so an interrupted move loses nothing.
 */
async function moveEntries(
  colDir: string,
  fromId: string,
  toId: string,
): Promise<void> {
  return withTimelineLock(colDir, async () => {
    const from = timelinePath(colDir, fromId)
    const to = timelinePath(colDir, toId)
    const fromBodies = bodyDir(colDir, fromId)
    const toBodies = bodyDir(colDir, toId)
    const kept = keptHistory.has(to)
    try {
      if (!kept) {
        // Removed first, so a failed move never shows another request's history.
        await rm(to, { force: true })
        await removeBodies(toBodies)
      }
      const entries = await loadTimeline(colDir, fromId)
      if (kept && entries.length > 0)
        throw new Error("the new ID holds history kept by a failed move")
      keptHistory.delete(to)
      if (entries.length === 0) return

      try {
        await mkdir(dirname(to), { recursive: true })
        const bodies = await listBodies(fromBodies)
        if (bodies.length > 0) await mkdir(toBodies, { recursive: true })
        for (const file of bodies)
          await copyFile(join(fromBodies, file), join(toBodies, file))
        await replaceTimeline(
          to,
          entries.map((entry) => ({
            ...entry,
            request: { ...entry.request, id: toId },
          })),
          from,
        )
      } catch (e) {
        await removeBodies(toBodies).catch(() => {})
        throw e
      }
      // The history is already at the new ID, so a leftover copy is harmless.
      await rm(from, { force: true }).catch(() => {})
      await removeBodies(fromBodies).catch(() => {})
    } catch (e) {
      keptHistory.add(from)
      throw new Error("filestore.moveTimeline: failed to move timeline", {
        cause: e,
      })
    } finally {
      // Also after a failure: a late save would overwrite the old file.
      renames.push({ colDir, from: fromId, to: toId, at: Date.now() })
    }
  })
}

async function collectTimelineFiles(dir: string): Promise<string[]> {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return []
    throw e
  }
  const nested = await Promise.all(
    entries.map((entry) => {
      // Runs have their own format.
      if (entry.name.startsWith(".")) return Promise.resolve([])
      const path = join(dir, entry.name)
      // A body directory can also be a folder that holds history.
      if (entry.isDirectory()) return collectTimelineFiles(path)
      return Promise.resolve(
        entry.isFile() && entry.name.endsWith(".yml") ? [path] : [],
      )
    }),
  )
  return nested.flat()
}

/** Gives saved sends and runs the new name of their environment. */
export async function renameTimelineEnvironment(
  colDir: string,
  from: string,
  to: string,
): Promise<void> {
  // Before the wait for the lock, so a later environment can reuse the old name.
  environmentRenames.push({ colDir, from, to, at: Date.now() })
  await settleAll([
    renameEntriesEnvironment(colDir, from, to),
    updateRuns(colDir, readRuns, (runs) =>
      runs.some((run) => run.envName === from)
        ? runs.map((run) =>
            run.envName === from ? { ...run, envName: to } : run,
          )
        : null,
    ),
  ])
}

/**
 * Each file is replaced whole, and one that cannot be updated does not stop
 * the others.
 */
async function renameEntriesEnvironment(
  colDir: string,
  from: string,
  to: string,
): Promise<void> {
  return withTimelineLock(colDir, async () => {
    const failures: unknown[] = []
    for (const path of await collectTimelineFiles(timelineDir(colDir))) {
      try {
        const entries = parseTimeline(await readFile(path, "utf8"))
        if (!entries.some((entry) => entry.envName === from)) continue
        await replaceTimeline(
          path,
          entries.map((entry) =>
            entry.envName === from ? { ...entry, envName: to } : entry,
          ),
        )
      } catch (e) {
        failures.push(e)
      }
    }
    if (failures.length > 0)
      throw new Error(
        `filestore.renameTimelineEnvironment: ${failures.length} history file(s) could not be updated`,
        { cause: failures[0] },
      )
  })
}

export async function pruneTimeline(
  colDir: string,
  maxEntries: number,
): Promise<void> {
  if (!Number.isSafeInteger(maxEntries) || maxEntries < 0) {
    throw new Error(
      "filestore.pruneTimeline: max entries must be a non-negative integer",
    )
  }
  await settleAll([
    pruneRuns(colDir, maxEntries),
    pruneEntries(colDir, maxEntries),
  ])
}

async function pruneRuns(colDir: string, maxEntries: number): Promise<void> {
  if (maxEntries === 0)
    return withRunsLock(
      colDir,
      () => rm(runsDir(colDir), { recursive: true, force: true }),
      true,
    )
  await updateRuns(
    colDir,
    (path) => readRuns(path).catch(() => []),
    (runs) => (runs.length > maxEntries ? runs.slice(0, maxEntries) : null),
  )
}

async function pruneEntries(colDir: string, maxEntries: number): Promise<void> {
  return withTimelineLock(colDir, async () => {
    const dir = timelineDir(colDir)
    try {
      if (maxEntries === 0) {
        await mkdir(dir, { recursive: true })
        for (const name of await readdir(dir))
          // pruneRuns() removes the runs, and another process may hold their lock.
          if (!name.startsWith(".runs"))
            await rm(join(dir, name), { recursive: true, force: true })
        return
      }
      for (const filePath of await collectTimelineFiles(dir)) {
        const reqId = relative(dir, filePath).slice(0, -".yml".length)
        const current = await readTimelineEntries(colDir, reqId)
        const evicted = current.slice(maxEntries)
        if (evicted.length === 0) continue
        await writeFile(
          filePath,
          yaml.dump(current.slice(0, maxEntries)),
          "utf8",
        )
        await Promise.all(
          evicted.map((entry) => removeEntryBodies(colDir, reqId, entry)),
        )
      }
    } catch (e) {
      throw new Error("filestore.pruneTimeline: failed to prune timeline", {
        cause: e,
      })
    }
  })
}

export async function clearTimelineForRequest(
  colDir: string,
  reqId: string,
): Promise<void> {
  const filePath = timelinePath(colDir, reqId)
  try {
    await mkdir(dirname(filePath), { recursive: true })
    await writeFile(filePath, yaml.dump([]), "utf8")
    await rm(bodyDir(colDir, reqId), { recursive: true, force: true })
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return
    throw e
  }
}

export async function clearAllTimeline(colDir: string): Promise<void> {
  const dir = timelineDir(colDir)
  try {
    await rm(dir, { recursive: true, force: true })
    await mkdir(dir, { recursive: true })
  } catch {
    // ignore
  }
}
