import { invoke } from "@tauri-apps/api/core"

// The only module that talks to noodle; replacing the shell means replacing this file.

// shortcut: these mirror the CLI JSON by hand; share them with src/app/services.ts
// once its types can be imported without the terminal UI.
export type TreeItem =
  | {
      type: "request"
      id: string
      name: string
      description?: string
      method: string
      url: string
    }
  | { type: "folder"; path: string; name: string; children: TreeItem[] }

export type RequestItem = Extract<TreeItem, { type: "request" }>

export interface Collection {
  path: string
  environments: string[]
  settings: { name?: string; environment?: string }
  tree: TreeItem[]
}

export interface RunResult {
  url: string
  ok: boolean
  cancelled?: true
  failureCategories: string[]
  error?: string
  warnings?: string[]
  response?: {
    status: number
    statusText: string
    headers: Record<string, string>
    body?: string
    bodyKind?: "binary"
    size?: number
    contentType?: string
    timeMs: number
    transfer?: { decodedBytes: number }
  }
}

interface Envelope<T> {
  data: T | null
  errors: string[]
}

async function call<T>(command: string, args?: Record<string, unknown>) {
  const { data, errors } = await invoke<Envelope<T>>(command, args)
  // A failed request still carries its result, so only missing data is an error.
  if (data === null) throw new Error(errors.join("\n") || "noodle failed")
  return data
}

export const loadThemeName = () => invoke<string | null>("theme_name")

export const listCollections = async () =>
  (await call<{ collections: string[] }>("list_collections")).collections

export const inspectCollection = (dir: string) =>
  call<Collection>("inspect_collection", { dir })

export const runRequest = async (dir: string, id: string, env: string) =>
  (await call<{ result: RunResult }>("run_request", { dir, id, env })).result

export const cancelRequest = () => invoke<void>("cancel_request")
