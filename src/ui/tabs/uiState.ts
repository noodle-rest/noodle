import { mkdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"
import * as yaml from "../../yaml"
import { FOLDER_FIELD_ORDER, type FieldKind } from "../editMode"

export type ResponseTabKind =
  | "body"
  | "headers"
  | "results"
  | "console"
  | "network"
  | "timeline"
  | "cookies"

export interface TabPrefs {
  requestTab: FieldKind
  responseTab: ResponseTabKind
}

function stateDir(colDir: string): string {
  return join(colDir, ".noodle")
}

function statePath(colDir: string): string {
  return join(colDir, ".noodle", "ui-state.yml")
}

const DEFAULTS: TabPrefs = { requestTab: "headers", responseTab: "body" }
const REQUEST_TABS = new Set<FieldKind>([
  "headers",
  "params",
  "pathParams",
  "body",
  "auth",
  "assertions",
  "captures",
  "preScript",
  "postScript",
  "tests",
  "documentation",
  "settings",
])

function requestTab(value: unknown): FieldKind {
  if (value === "automation") return "assertions"
  return typeof value === "string" && REQUEST_TABS.has(value as FieldKind)
    ? (value as FieldKind)
    : DEFAULTS.requestTab
}

// Top-level keys that are not request IDs.
const RESERVED_KEYS = new Set([
  "lastRequest",
  "expanded_folders",
  "folder_tabs",
])

const DEFAULT_FOLDER_TAB: FieldKind = "meta"

function parseFolderTabs(value: unknown): Map<string, FieldKind> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return new Map()
  return new Map(
    Object.entries(value).filter(([, tab]) => FOLDER_FIELD_ORDER.includes(tab)),
  )
}

export function isDefaultPrefs(prefs: TabPrefs): boolean {
  return (
    prefs.requestTab === DEFAULTS.requestTab &&
    prefs.responseTab === DEFAULTS.responseTab
  )
}

// ── Write serialization ──────────────────────────────────────────────

let writeMutex: Promise<void> = Promise.resolve()

function withWriteLock<T>(fn: () => Promise<T>): Promise<T> {
  const prev = writeMutex
  let resolve: () => void
  writeMutex = new Promise<void>((r) => {
    resolve = r
  })
  return prev.then(() => fn()).finally(() => resolve!())
}

// ── Unified state writer ─────────────────────────────────────────────

async function saveStateAtomically(
  colDir: string,
  opts: {
    lastRequestId?: string
    tabPrefs?: Map<string, TabPrefs>
    validRequestIds?: Set<string>
    expandedFolders?: string[]
    folderTabs?: Map<string, FieldKind>
    validFolderPaths?: Set<string>
  },
): Promise<void> {
  return withWriteLock(async () => {
    const dir = stateDir(colDir)
    await mkdir(dir, { recursive: true })

    let obj: Record<string, unknown> = {}
    try {
      const raw = await readFile(statePath(colDir), "utf8")
      const data = yaml.load(raw)
      if (data && typeof data === "object") {
        obj = data as Record<string, unknown>
      }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") {
        throw new Error("Failed to read ui-state.yml", { cause: e })
      }
    }

    if (opts.lastRequestId !== undefined) {
      obj.lastRequest = opts.lastRequestId
    }

    if (opts.expandedFolders !== undefined) {
      if (opts.expandedFolders.length > 0) {
        obj.expanded_folders = opts.expandedFolders
      } else {
        delete obj.expanded_folders
      }
    }

    if (opts.folderTabs || opts.validFolderPaths) {
      const tabs = [
        ...new Map([
          ...parseFolderTabs(obj.folder_tabs),
          ...(opts.folderTabs ?? []),
        ]),
      ].filter(
        ([path, tab]) =>
          tab !== DEFAULT_FOLDER_TAB &&
          (opts.validFolderPaths?.has(path) ?? true),
      )
      if (tabs.length > 0) obj.folder_tabs = Object.fromEntries(tabs)
      else delete obj.folder_tabs
    }

    if (opts.tabPrefs) {
      for (const [key, val] of opts.tabPrefs) {
        if (RESERVED_KEYS.has(key)) continue
        if (isDefaultPrefs(val)) {
          delete obj[key]
        } else {
          obj[key] = { request: val.requestTab, response: val.responseTab }
        }
      }
    }

    if (opts.validRequestIds) {
      for (const key of Object.keys(obj)) {
        if (RESERVED_KEYS.has(key)) continue
        if (!opts.validRequestIds.has(key)) {
          delete obj[key]
        }
      }
    }

    const yamlText = yaml.dump(obj)
    await writeFile(statePath(colDir), yamlText, "utf8")
  })
}

// ── Public API ───────────────────────────────────────────────────────

export async function loadUIState(
  colDir: string,
): Promise<Map<string, TabPrefs>> {
  try {
    const raw = await readFile(statePath(colDir), "utf8")
    const data = yaml.load(raw)
    if (!data || typeof data !== "object") return new Map()
    const obj = data as Record<string, unknown>
    const map = new Map<string, TabPrefs>()
    for (const [key, val] of Object.entries(obj)) {
      if (RESERVED_KEYS.has(key)) continue
      if (val && typeof val === "object" && !Array.isArray(val)) {
        const v = val as Record<string, unknown>
        const response =
          v.response === "body" ||
          v.response === "headers" ||
          v.response === "results" ||
          v.response === "console" ||
          v.response === "network" ||
          v.response === "timeline" ||
          v.response === "cookies"
            ? v.response
            : DEFAULTS.responseTab
        map.set(key, {
          requestTab: requestTab(v.request),
          responseTab: response as ResponseTabKind,
        })
      }
    }
    return map
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return new Map()
    return new Map()
  }
}

export async function saveUIState(
  colDir: string,
  map: Map<string, TabPrefs>,
  validRequestIds?: Set<string>,
): Promise<void> {
  return saveStateAtomically(colDir, { tabPrefs: map, validRequestIds })
}

export async function loadFolderTabs(
  colDir: string,
): Promise<Map<string, FieldKind>> {
  try {
    const data = yaml.load(await readFile(statePath(colDir), "utf8"))
    return parseFolderTabs((data as Record<string, unknown>)?.folder_tabs)
  } catch {
    return new Map()
  }
}

export async function saveFolderTabs(
  colDir: string,
  folderTabs: Map<string, FieldKind>,
  validFolderPaths?: Set<string>,
): Promise<void> {
  return saveStateAtomically(colDir, { folderTabs, validFolderPaths })
}

export async function loadLastRequest(
  colDir: string,
): Promise<string | undefined> {
  try {
    const raw = await readFile(statePath(colDir), "utf8")
    const data = yaml.load(raw)
    if (!data || typeof data !== "object") return undefined
    const obj = data as Record<string, unknown>
    if (typeof obj.lastRequest === "string") return obj.lastRequest
    return undefined
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return undefined
    return undefined
  }
}

export async function saveLastRequest(
  colDir: string,
  requestId: string,
  validRequestIds?: Set<string>,
  validFolderPaths?: Set<string>,
): Promise<void> {
  return saveStateAtomically(colDir, {
    lastRequestId: requestId,
    validRequestIds,
    validFolderPaths,
  })
}

export async function loadExpandedFolders(
  colDir: string,
): Promise<Set<string>> {
  try {
    const raw = await readFile(statePath(colDir), "utf8")
    const data = yaml.load(raw)
    if (!data || typeof data !== "object") return new Set()
    const obj = data as Record<string, unknown>
    if (Array.isArray(obj.expanded_folders)) {
      return new Set(obj.expanded_folders.filter((v) => typeof v === "string"))
    }
    return new Set()
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return new Set()
    return new Set()
  }
}

export async function saveExpandedFolders(
  colDir: string,
  expanded: Set<string>,
): Promise<void> {
  return saveStateAtomically(colDir, {
    expandedFolders: [...expanded],
  })
}
