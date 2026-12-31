import { Channel, invoke, isTauri } from "@tauri-apps/api/core"
import { activityFileName, entryFileName } from "../../../src/format"
import type { TimelineEntry } from "../../../src/schema"
import type {
  PathSetting,
  RunStep,
  ServeEvent,
  ServeMethods,
} from "../../../src/app/serve"

// The only module that talks to noodle and the window; replacing the shell means
// replacing this file.

type Method = keyof ServeMethods
type Params<K extends Method> = Parameters<ServeMethods[K]>[0]
type Result<K extends Method> = Awaited<ReturnType<ServeMethods[K]>>

export type Collection = Result<"open">
export type TreeItem = Collection["tree"][number]
export type Settings = Result<"settings">
export type RunResult = Result<"run">
export type AppSettings = Result<"appSettings">
export type CollectionSettings = Result<"collectionSettings">
export type CookieJar = Result<"cookies">
export type ImportPreview = Result<"previewImport">
/** A folder that is not a collection yet. */
export type FoundFolder = Required<Result<"openFolder">>
export type TabPrefs = Collection["tabs"][string]
export type {
  CertificateChange,
  CollectionChange,
  CookieTarget,
  EnvironmentFile,
  FolderFile,
  OpenRequest,
  PathSetting,
  RunPlace,
  RunStep,
  SendResult,
  TokenParams,
  TokenStatus,
} from "../../../src/app/serve"
export type { FolderFields } from "../../../src/folderFields"

export class NoodleError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message)
  }
}

interface Pending {
  resolve: (result: unknown) => void
  reject: (error: Error) => void
  /** Its shape is that of the method. */
  onProgress?: (progress: never) => void
}

const pending = new Map<number, Pending>()
let nextId = 0
let connection: Promise<void> | undefined
let quitRequested = () => {}
/** A file over the window; `path` comes when it is dropped. */
interface FileDrag {
  over: boolean
  path?: string
}
let fileDragged = (_: FileDrag) => {}

function receive(line: string) {
  let message
  try {
    message = JSON.parse(line)
  } catch {
    return // Not a protocol message.
  }
  if (message.event === "quit") return quitRequested()
  if (message.event === "drag") return fileDragged(message)
  if (message.event === "exit") {
    connection = undefined
    for (const { reject } of pending.values())
      reject(new NoodleError("noodle stopped. Try again to restart it."))
    pending.clear()
    return
  }
  const call = pending.get(message.id)
  if (message.event === "progress") return call?.onProgress?.(message as never)
  pending.delete(message.id)
  if (message.error)
    call?.reject(new NoodleError(message.error.message, message.error.code))
  else call?.resolve(message.result)
}

function connect(): Promise<void> {
  const messages = new Channel<string>()
  messages.onmessage = receive
  return invoke<void>("connect", { messages }).catch((error) => {
    connection = undefined
    throw new NoodleError(String(error))
  })
}

function start<K extends Method>(
  method: K,
  params: Params<K>,
  onProgress?: Pending["onProgress"],
): { id: number; result: Promise<Result<K>> } {
  const id = ++nextId
  const result = (async () => {
    await (connection ??= connect())
    return new Promise<unknown>((resolve, reject) => {
      pending.set(id, {
        resolve,
        reject,
        onProgress,
      })
      invoke("send", {
        message: JSON.stringify({ id, method, params }),
      }).catch((error) => {
        pending.delete(id)
        reject(new NoodleError(String(error)))
      })
    })
  })()
  return { id, result: result as Promise<Result<K>> }
}

export const call = <K extends Method>(method: K, params: Params<K>) =>
  start(method, params).result

export const sendRequest = (
  params: Params<"send">,
  onProgress: (progress: ServeEvent) => void,
) => start("send", params, onProgress)

export const startRun = (
  params: Params<"run">,
  onStep: (step: RunStep) => void,
) => start("run", params, ({ step }: { step: RunStep }) => onStep(step))

/** Its ID, for `cancel`, comes before the answer. */
export const previewImport = (params: Params<"previewImport">) =>
  start("previewImport", params)

/** Its ID, for `cancel`, comes before the answer. */
export const fetchToken = (params: Params<"fetchToken">) =>
  start("fetchToken", params)

/** Only the window of the system tells it, not a browser. Returns what ends it. */
export function onFileDrag(handle: (drag: FileDrag) => void) {
  fileDragged = handle
  return () => {
    fileDragged = () => {}
  }
}

export const setUnsaved = (unsaved: boolean) =>
  void invoke("set_unsaved", { unsaved })
/**
 * Asks for a file with the dialog of the system, or with a collection, for one of
 * its scripts. Returns its path as a request or, with `setting`, as the settings
 * store it, or null without a choice.
 */
export async function pickFile(
  dir?: string,
  setting?: PathSetting,
): Promise<string | null> {
  const path = await invoke<string | null>("pick_file", {
    folder: dir,
    extension: dir && "js",
    directory: setting === "folder",
  })
  return path && call("shortPath", { path, dir, setting })
}
/** Asks where to save a file. Returns its path, or null without a choice. */
async function saveAs(
  name: string,
  write: (path: string, replace: boolean) => Promise<{ path: string }>,
): Promise<string | null> {
  const path = await invoke<string | null>("save_file", { name })
  // The dialog of the system asks before it replaces a file; the prompt of a browser does not.
  return path && (await write(path, isTauri())).path
}
export const saveResponse = (
  request: { dir: string; id: string },
  name: string,
) =>
  saveAs(name, (path, replace) =>
    call("saveResponse", { ...request, path, replace }),
  )
/** One value of a response. */
export const saveValue = (value: string, name: string) =>
  saveAs(name, (path, replace) => call("saveValue", { value, path, replace }))
/** What the Activity tab of a folder shows. */
export const saveActivity = (params: Params<"folderActivity">) =>
  saveAs(activityFileName(params.path, params.environment), (file, replace) =>
    call("exportActivity", { ...params, file, replace }),
  )
/** An entry of the Timeline, whole. */
export const saveEntry = (dir: string, id: string, entry: TimelineEntry) =>
  saveAs(entryFileName(id, entry.timestamp), (file, replace) =>
    call("exportEntry", { dir, id, entry, file, replace }),
  )
export const quit = () => void invoke("quit")
/** Null where the system draws the title bar and its buttons. */
export const isMaximized = () => invoke<boolean | null>("is_maximized")
export const pressWindowButton = (button: "minimize" | "maximize" | "close") =>
  void invoke("press_window_button", { button })
/** The number of a newer version of the app, or null. */
export const checkUpdate = () => invoke<string | null>("check_update")
export function downloadUpdate(onPercent: (percent: number) => void) {
  const progress = new Channel<number>()
  progress.onmessage = onPercent
  return invoke<void>("download_update", { progress })
}
/** Ends the app and starts the new one, so it only returns when it fails. */
export const installUpdate = () => invoke<void>("install_update")
export function onQuitRequest(ask: () => void) {
  quitRequested = ask
}
