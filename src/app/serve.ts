import { createHash, randomUUID } from "node:crypto"
import { existsSync, readFileSync, lstatSync } from "node:fs"
import {
  access,
  chmod,
  lstat,
  mkdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises"
import { homedir } from "node:os"
import {
  basename,
  dirname,
  isAbsolute,
  join,
  parse,
  relative,
  resolve,
  sep,
} from "node:path"
import pkg from "../../package.json" with { type: "json" }
import {
  CONFIG_FILE_NAME,
  loadConfig,
  saveConfig,
  type NoodleConfig,
} from "../config"
import { FONT_SIZE } from "../fontSize"
import { installNoodleSkill } from "../agentSkill"
import { installCli } from "../cliInstall"
import { generateCode, getCodeTarget } from "../codegen"
import { CODE_LANGUAGES } from "../codegen/targets"
import { formatImportCounts, isSkippedItem } from "../converters"
import { parseCurl } from "../converters/curl/parse"
import { slugify } from "../converters/shared"
import type { CollectionHooks, RunStage } from "../collectionHooks"
import { placesFor, withSeq } from "../collectionOrder"
import type { CollectionCookieJar } from "../cookies"
import { env } from "../env"
import {
  cloneEnvironmentWithSecrets,
  deleteEnvironmentWithSecrets,
  environmentDraft,
  newVarId,
  saveEnvironmentDraft,
} from "../env/edit"
import { listEnvironmentsWithColors } from "../env/listWithColors"
import { STREAM_RETAIN_LIMIT } from "../executionBounds"
import { executionStatus, type ExecutionStatus } from "../executionResults"
import { acquireFileLock } from "../fileLock"
import {
  activityCsv,
  activityRequests,
  activitySummary,
  computeFolderActivity,
  elsewhereNote,
  loadHistories,
  type ChildRequest,
} from "../folderActivity"
import {
  DEFAULT_TIMELINE_MAX_ENTRIES,
  deleteFolder,
  deleteRequest,
  filestore,
  flushTimelines,
  loadCollectionFiles,
  loadLastStatus,
  loadSettings,
  loadTimeline,
  loadTimelineBody,
  timelineEntryText,
  moveTimeline,
  parseSettingsText,
  pruneTimeline,
  renameTimelineEnvironment,
  saveFolder,
  saveRequest,
  saveSettings,
  saveTimelineEntry,
} from "../filestore"
import {
  AUTH_INHERITANCE_VERSION,
  withExplicitAuth,
} from "../filestore/migrate"
import { committedText, gitChanges } from "../git"
import { folderOf, parseFolderFields, type FolderFields } from "../folderFields"
import { loadIterationData, runResultKey } from "../iterationData"
import { lang } from "../lang"
import { isExternalScriptSource } from "../lang/scriptSource"
import {
  detectExternalEditors,
  launchExternalEditor,
  resolveExternalEditor,
} from "../externalEditor"
import { isImportUrl } from "../importSource"
import { createLiveBody, livePublishMs } from "../liveBody"
import {
  createProxyFetcher,
  resolveProxyPolicy,
  takeSystemProxyFromEnv,
} from "../proxy"
import { validateId, validateRequestBasename } from "../requestId"
import { replaceFile } from "../replaceFile"
import type { BodyProgress } from "../requests/send"
import { executeRequestLifecycle } from "../requestLifecycle"
import {
  binaryCopyError,
  responseByteSize,
  responseContentType,
  responseMetadataText,
  responsePreview,
  suggestedResponseFilename,
} from "../responseBody"
import { LINKS, newsUrl, type LinkName } from "../links"
import { mergeFolderOverrides } from "../requests/mergeFolderOverrides"
import {
  clearOAuth2Token,
  currentOAuth2Token,
  oauth2TokenStatus,
  resolveOAuth2Token,
} from "../requests/oauth2"
import { transport } from "../requests/httpTransport"
import { openSystemBrowser } from "../requests/oauth2Browser"
import { substitute } from "../requests/substitute"
import { openResponseFile, saveResponseFile } from "../responseFile"
import { boundedRunnerEntry, retainRunnerSnapshot } from "../runnerSession"
import { RunScope } from "../runScope"
import {
  applySettingsSecretTransaction,
  deleteAppSettingSecret,
  deleteCollectionSettingSecret,
  ensureCollectionId,
  getAppSettingSecret,
  getCollectionSettingSecret,
  loadAppProxyCredentials,
  loadCollectionProxyCredentials,
  setAppSettingSecret,
  setCollectionSettingSecret,
  type SecretMutation,
} from "../secrets"
import type {
  Collection,
  CollectionItem,
  Auth,
  ClientCertificateProfile,
  CollectionSettings,
  CollectionTlsSettings,
  Environment,
  NetworkEvent,
  OAuth2Auth,
  Request,
  Response,
  ScriptFields,
  SecretStatus,
  SseEvent,
  TimelineBodyRef,
  TimelineEntry,
} from "../schema"
import {
  environmentSecretValues,
  redactKnownSecrets,
  requestSensitiveValues,
} from "../secrets/redact"
import { validateScriptSyntax, type ScriptPhase } from "../preRequestScript"
import { SCRIPT_TABS, scriptText } from "../scriptAuthoring"
import { createScriptSourceResolver } from "../scriptSourceResolver"
import { effectiveRequestTags } from "../tags"
import { buildTimelineEntry } from "../timelineEntry"
import { isValidTlsHost, resolveTlsPath } from "../tls"
import { getExportTargetPath, type ExportFormat } from "../ui/collectionExport"
import { planCollectionImport } from "../ui/collectionImport"
import { formatCodeFields } from "../ui/editor/codeFormatting"
import { formatYamlValidationNotice } from "../ui/editor/yamlValidation"
import { validateJsonContent } from "../ui/editor/jsonValidation"
import type { ScriptCompletionContext } from "../ui/editor/scriptCompletion"
import { createScriptDiagnostics } from "../ui/editor/scriptDiagnostics"
import {
  Definitions,
  findKeybindConflict,
  keybindOverrides,
  keyEventToBinding,
  parseOverrides,
  type KeybindName,
  type KeybindOverrides,
} from "../ui/keybind"
import { KEYBINDS_FILE_NAME, saveKeybinds } from "../ui/keybindConfig"
import { describeLargeValue, largeValueBytes } from "../ui/largeValue"
import { listPathCompletions } from "../ui/path-completion/pathCompletion"
import type { FolderFieldKind } from "../ui/editMode"
import { resolveCollectionRegistration } from "../ui/settings/collectionRegistry"
import {
  loadExpandedFolders,
  loadFolderTabs,
  loadLastRequest,
  loadUIState,
  saveExpandedFolders,
  saveFolderTabs,
  saveLastRequest,
  saveUIState,
  type TabPrefs,
} from "../ui/tabs/uiState"
import {
  collapseUserPath,
  expandUserPath,
  getNoodleConfigDir,
  validateFilenameSegment,
} from "../userPath"
import * as yaml from "../yaml"
import {
  closeCookieJar,
  collectionRun,
  collectionTree,
  cookieJarFor,
  cookieList,
  createCollection,
  environmentFor,
  errorMessage,
  initCollection,
  isCollectionRoot,
  persistResponseCaptures,
  persistScriptChanges,
  proxyPolicyFor,
  requireCollectionRoot,
  tlsPolicyFor,
  type CookieListItem,
} from "./services"
import { runExport } from "./export"
import {
  loadImportSource,
  writeImport,
  type ImportPlan,
  type LoadedSource,
} from "./import"

/** The path of a file or folder in the settings, which have no variables. */
export type PathSetting = "file" | "folder"

/** A whole disk has no preview: reading a folder of requests takes far less. */
const OPEN_FOLDER_MS = 5000

/** A `$` in the name of a file is not a variable. */
const literalPath = (path: string) => path.replaceAll("$", "$$$$")

/** What arrived of a response since the last report. */
export type ServeEvent = {
  event: "progress"
  id: number
  /** Only in the first report, which comes with the headers. */
  head?: Pick<
    Response,
    | "status"
    | "statusText"
    | "headers"
    | "sentHeaders"
    | "sentCookies"
    | "cookies"
    | "network"
  > & { contentType: string; receivedAt?: number }
  /** The size of all that arrived. */
  bytes: number
  /** The size of what is kept of it. */
  size: number
  /** New text; undefined for a binary body, and until its kind is known. */
  text?: string
  /** New events of an event stream. */
  events: SseEvent[]
  /** Whether the limit was reached, after which only the size still grows. */
  truncated: boolean
}

/** One request of a run, which a data file repeats. */
export interface RunPlace {
  id: string
  stage?: RunStage
  iteration?: number
}

/** One result, without what its checks said when the run was too long. */
type RunEntry = TimelineEntry & { resultsOmitted?: boolean }

/** What happened in a run. The rest of a result stays in noodle until `runEntry` asks for it. */
export type RunStep =
  | {
      type: "start"
      requests: Omit<RunPlace, "iteration">[]
      iterations?: number
    }
  | ({ type: "sending" } & RunPlace)
  | ({
      type: "done"
      outcome: "passed" | "failed" | "cancelled"
      status?: number
      timeMs: number
    } & RunPlace)
  | ({ type: "skipped" } & RunPlace)

export type RunEvent = { event: "progress"; id: number; step: RunStep }

/** A body that can be saved. Its bytes stay in noodle until the request is sent again. */
export interface ResponseFile {
  /** What to call it when it is saved. */
  name: string
  /** How a window can show it. */
  preview?: "image" | "pdf"
  /** Its status, type, size, and name as text. Only for a binary body or an SVG, not for other text. */
  details?: string
  /** Whether all of it arrived; a part is not shown or saved. */
  complete: boolean
  /** Why it cannot be copied as base64. */
  copyError?: string
}

export interface SendResult {
  status: "done" | "cancelled" | "error"
  error?: string
  // Unredacted, like the TUI: the peer is the user's own app.
  response?: Omit<Response, "bodyBytes"> & {
    size: number
    contentType: string
    /** When it started to arrive. */
    receivedAt?: number
    file?: ResponseFile
  }
  network?: NetworkEvent[]
  execution: Awaited<ReturnType<typeof executeRequestLifecycle>>["execution"]
  /** One mark for all checks and scripts, or null without any. */
  executionStatus: ExecutionStatus | null
  warnings: string[]
  /** The jar could not be read before the send, or not be written after it, or only without encryption. */
  cookieProblem?: "unread" | "unsaved" | "unencrypted"
}

/** Whose OAuth 2 token it is. */
export interface TokenParams {
  dir: string
  /** Of the request, or the path of the folder; empty for the collection. */
  id: string
  /** Its auth, also when it is not saved. */
  auth: Auth
  environment?: string
}

export interface TokenStatus {
  /** Whether a new one needs the browser of the user. */
  inBrowser: boolean
  /** Undefined without a stored one. */
  token?: { expiresAt?: number; sessionOnly: boolean }
}

/** One cookie, all cookies of a domain, or the whole jar. */
export type CookieTarget =
  | "all"
  | { domain: string }
  | Pick<CookieListItem, "domain" | "path" | "name">

export interface OpenRequest {
  request: Request
  // Identifies the file content, so a save can detect a change on disk.
  version: string
  /** The YAML of the file. */
  text: string
}

export interface FolderFile {
  folder: FolderFields
  version: string
  /** The YAML of the file; empty without one. */
  text: string
}

export interface EnvironmentRow {
  name: string
  /** Empty for a stored secret: its value leaves noodle only through revealSecret. */
  value: string
  enabled: boolean
  type: "text" | "secret"
  /** The name in the file, for a row that comes from it. */
  origin?: string
  /** Where the value of a secret in the file comes from. */
  status?: SecretStatus
}

export interface EnvironmentFile {
  name: string
  color?: string
  rows: EnvironmentRow[]
  version: string
}

type CollectionFields = Partial<
  Pick<
    CollectionSettings,
    | "name"
    | "description"
    | "timelineMaxEntries"
    | "hooks"
    | "cookies"
    | "auth"
    | "scripts"
    | "tests"
    | "proxy"
  >
>
/** What changes in the settings of a collection. Null removes a value: JSON has no undefined. */
export type CollectionChange = {
  [K in keyof CollectionFields]: CollectionFields[K] | null
} & {
  /** Only what it names changes; `changeCertificate` has the certificates. */
  tls?: Omit<CollectionTlsSettings, "clientCertificates">
}

/** `null` takes the port away, because JSON drops what is undefined. */
export type CertificateChange = Partial<
  Omit<ClientCertificateProfile, "secretId" | "port">
> & { port?: number | null }

class ServeError extends Error {
  constructor(
    message: string,
    readonly code: "conflict",
  ) {
    super(message)
  }
}

const requestPath = (root: string, id: string) => {
  validateId(id)
  validateRequestBasename(id)
  return join(root, `${id}.yml`)
}

/** At once, so that nothing changes the file between this and a save. */
function readKeybinds(configDir: string) {
  const file = join(configDir, KEYBINDS_FILE_NAME)
  const saved = existsSync(file) ? yaml.load(readFileSync(file, "utf8")) : {}
  return parseOverrides((saved ?? {}) as Record<string, unknown>)
}

/** The keys that differ from the terminal app's defaults, or why they cannot be read. */
function changedKeybinds(configDir: string): {
  keybinds: KeybindOverrides
  keybindError?: string
} {
  try {
    return { keybinds: keybindOverrides(readKeybinds(configDir)) }
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error)
    return { keybinds: {}, keybindError: `${KEYBINDS_FILE_NAME}: ${reason}` }
  }
}

// The disk lists them in another order after each save.
const byName = (a: string, b: string) => a.localeCompare(b)

const environmentsIn = (root: string) => join(root, ".environments")

const loadWithoutVault = (root: string, name: string) =>
  env.loadEnvironment(environmentsIn(root), name, {
    resolveSecrets: false,
  })

const secretNames = ({ secretVars = {} }: Environment) =>
  Object.keys(secretVars).filter((name) => secretVars[name] !== "disabled")

/** The auth of the collection as "", and of each folder that does not inherit it. Never its values. */
function authsOf({ auth, items }: Collection) {
  // Without a prototype, so that a folder can be named "__proto__".
  const auths: Record<string, { type: Auth["type"]; name: string }> =
    Object.create(null)
  if (auth) auths[""] = { type: auth.type, name: "" }
  const add = (items: CollectionItem[]) => {
    for (const item of items) {
      if (item.type !== "folder") continue
      const { path, name, overrides, children } = item.data
      if (overrides?.auth && overrides.auth.type !== "inherit")
        auths[path] = { type: overrides.auth.type, name }
      add(children)
    }
  }
  add(items)
  return auths
}

/** Which scripts the collection, as "", and each folder has, for the requests inside. Never their source. */
function scriptsOf({ scripts, tests, items }: Collection) {
  const owners: Record<string, { name: string; phases: ScriptPhase[] }> = {}
  const add = (path: string, name: string, fields: ScriptFields) => {
    const phases = SCRIPT_TABS.map(({ phase }) => phase).filter((phase) =>
      scriptText(fields, phase),
    )
    if (phases.length) owners[path] = { name, phases }
  }
  const addAll = (items: CollectionItem[]) => {
    for (const { type, data } of items) {
      if (type !== "folder") continue
      add(data.path, data.name, data)
      addAll(data.children)
    }
  }
  add("", "", { scripts, tests })
  addAll(items)
  return owners
}

/** Names only; undefined for a file that cannot be read. */
async function variableNames(root: string, name: string) {
  const loaded = await loadWithoutVault(root, name).catch(() => undefined)
  return loaded && [...Object.keys(loaded.vars), ...secretNames(loaded)]
}

/** The environment, with secret values that must not leave noodle, and its file. */
async function readEnvironment(
  root: string,
  name: string,
  options?: { resolveSecrets: boolean },
) {
  const dir = environmentsIn(root)
  validateFilenameSegment(name)
  // First, so that a change while the vault answers shows as a conflict later.
  const text = await readFile(join(dir, `${name}.env`), "utf8")
  const loaded = environmentDraft(await env.loadEnvironment(dir, name, options))
  const file: EnvironmentFile = {
    name,
    color: loaded.draft.color,
    rows: loaded.draft.varRows.map((row) => ({
      name: row.key,
      value: row.secret ? "" : row.value,
      enabled: row.enabled,
      type: row.secret ? "secret" : "text",
      origin: row.key,
      status: row.secretStatus,
    })),
    version: createHash("sha256").update(text).digest("hex"),
  }
  return { ...loaded, file }
}

async function readRequest(root: string, id: string): Promise<OpenRequest> {
  const text = await readFile(requestPath(root, id), "utf8")
  return {
    request: lang.parseRequest(id, text),
    version: createHash("sha256").update(text).digest("hex"),
    text,
  }
}

async function readFolder(root: string, path: string): Promise<FolderFile> {
  validateId(path)
  const dir = join(root, path)
  // A folder does not need the file.
  const text = await readFile(join(dir, "folder.yml"), "utf8").catch(
    async (error) => {
      if (error.code === "ENOENT" && (await exists(dir))) return ""
      throw error
    },
  )
  return {
    folder: parseFolderFields(path, text),
    version: createHash("sha256").update(text).digest("hex"),
    text,
  }
}

/** Two windows must not both find the same version and then both write. */
async function withRequestLock<T>(root: string, change: () => Promise<T>) {
  const lock = await acquireFileLock(join(root, ".noodle", "requests"), {
    lockTimeoutMs: 5000,
    minBackoffMs: 10,
    maxBackoffMs: 50,
    recoverDeadOwner: true,
  })
  try {
    return await change()
  } finally {
    await lock.release()
  }
}

/**
 * In order, because each change writes all of settings.yml. Also locks requests,
 * which can be hooks. Returns what is saved, before another process changes it.
 */
const changeSettings = (
  root: string,
  change: (settings: CollectionSettings) => CollectionSettings,
  /** What changes in the vault. It can still refuse the change. */
  secrets: (settings: CollectionSettings) => SecretMutation[] = () => [],
) =>
  withRequestLock(root, async () => {
    await applySettingsSecretTransaction(
      secrets(await loadSettings(root)),
      // Again, because the first secret gives the collection its ID.
      async () => saveSettings(root, change(await loadSettings(root))),
    )
    return loadSettings(root)
  })

/** Refuses a broken file, which loadConfig reads as empty: saving that would lose it. */
async function changeConfig(
  dir: string,
  change: (config: NoodleConfig) => NoodleConfig,
) {
  const file = join(dir, CONFIG_FILE_NAME)
  if (await exists(file)) {
    const saved = yaml.load(await readFile(file, "utf8"))
    if (!saved || typeof saved !== "object")
      throw new Error(`${CONFIG_FILE_NAME} could not be read`)
  }
  saveConfig(dir, change(loadConfig(dir)))
}

/** Stores or, without a value, deletes a login of the proxy of the app or of a collection. */
const proxySecret = (
  root: string | undefined,
  name: "proxy:username" | "proxy:password",
  value?: string,
): SecretMutation => ({
  get: () =>
    root ? getCollectionSettingSecret(root, name) : getAppSettingSecret(name),
  set: (value) =>
    root
      ? setCollectionSettingSecret(root, name, value)
      : setAppSettingSecret(name, value),
  delete: () =>
    root
      ? deleteCollectionSettingSecret(root, name)
      : deleteAppSettingSecret(name),
  value: value || undefined,
})
const noProxyLogin = (root?: string) => [
  proxySecret(root, "proxy:username"),
  proxySecret(root, "proxy:password"),
]

/** Whether it is stored; the value stays in noodle. Without the vault, the other settings still work. */
const storedPassword = (
  login: Promise<{ password?: string }>,
): Promise<{ hasPassword: boolean; vaultError?: string }> =>
  login.then(
    ({ password }) => ({ hasPassword: !!password }),
    (error: Error) => ({ hasPassword: false, vaultError: error.message }),
  )

type AnyProxy = { mode: string; auth?: boolean } | undefined
/** The login stays with a proxy of its own; any other mode refuses it. */
const withLogin = <T extends AnyProxy>(next: T, before: AnyProxy): T =>
  next?.mode === "custom" ? { ...next, auth: before?.auth } : next
const losesLogin = (next: AnyProxy, before: AnyProxy) =>
  !!before?.auth && next?.mode !== "custom"

const passphrase = (
  root: string,
  id: string,
  value?: string,
): SecretMutation => {
  const name = `tls:${id}:passphrase` as const
  return {
    get: () => getCollectionSettingSecret(root, name),
    set: (value) => setCollectionSettingSecret(root, name, value),
    delete: () => deleteCollectionSettingSecret(root, name),
    value: value || undefined,
  }
}

/** Noodle refuses an active certificate that is not complete. */
function checkedCertificate(profile: ClientCertificateProfile) {
  const { host, certFile, keyFile } = profile
  if (host.trim() && !isValidTlsHost(host))
    throw new Error("Enter only a host name, such as api.example.com")
  return host.trim() && certFile.trim() && keyFile.trim()
    ? profile
    : { ...profile, enabled: false }
}

async function assertUnchanged(root: string, id: string, version?: string) {
  if (version === undefined) return
  const current = await readRequest(root, id).catch(() => null)
  if (current?.version !== version)
    throw new ServeError(
      "The request changed on disk. Save or discard your changes first.",
      "conflict",
    )
}

/** For a request, or for all of a folder when its path ends with "/". */
async function assertNotHook(root: string, id: string) {
  const { hooks } = await loadSettings(root)
  for (const [stage, hook] of Object.entries(hooks ?? {}))
    if (hook === id || (id.endsWith("/") && hook?.startsWith(id)))
      throw new Error(
        `Unassign the ${stage} hook in the collection settings first`,
      )
}

const parentOf = (path: string) =>
  path.slice(0, Math.max(0, path.lastIndexOf("/")))

function childPath(parent: string, name: string): string {
  const base = slugify(name)
  if (!base) throw new Error("Enter a name with letters or numbers")
  const path = parent ? `${parent}/${base}` : base
  validateId(path)
  return path
}

async function saveNew(
  root: string,
  request: Request,
  file?: { text: string; mode: number },
) {
  await saveRequest(root, request, { overwrite: false, ...file }).catch(
    (error) => {
      if (error.cause?.code !== "EEXIST") throw error
      throw new Error(`"${request.id}" already exists`, { cause: error })
    },
  )
}

/** Its ID, or the path of a folder with a "/" at the end. */
const placeOf = (item: CollectionItem) =>
  item.type === "request" ? item.data.id : `${item.data.path}/`

function itemsIn(items: CollectionItem[], path: string): CollectionItem[] {
  if (!path) return items
  for (const item of items)
    if (item.type === "folder" && `${path}/`.startsWith(placeOf(item)))
      return item.data.path === path
        ? item.data.children
        : itemsIn(item.data.children, path)
  throw new Error(`The folder "${path}" is no longer there`)
}

/** What a YAML file of a collection is, by its path: the settings, a folder.yml, or a request. */
function yamlTarget(file: string) {
  if (file === "settings.yml") return { kind: "settings" as const, id: "" }
  if (!file.endsWith(".yml")) throw new Error(`${file} is not a YAML file`)
  const id = file.slice(0, -".yml".length)
  validateId(id)
  if (id.endsWith("/folder"))
    return { kind: "folder" as const, id: parentOf(id) }
  validateRequestBasename(id)
  return { kind: "request" as const, id }
}

/** Why noodle cannot read this text as that file, with its line when it is known. */
function yamlProblem(file: string, text: string): string | undefined {
  const { kind, id } = yamlTarget(file)
  try {
    if (kind === "settings") parseSettingsText(text)
    else if (kind === "folder") parseFolderFields(id, text)
    else lang.parseRequest(id, text)
  } catch (error) {
    return formatYamlValidationNotice({
      kind: kind === "folder" ? "folder" : "request",
      fileName: file,
      source: text,
      error: plainMessage(error).replace(/^settings\.yml: /, ""),
    }).detail
  }
}

/** Never outside of the collection: loading skips links, so they are no files of it. */
async function yamlPath(root: string, file: string) {
  yamlTarget(file)
  let path = root
  for (const name of file.split("/")) {
    path = join(path, name)
    if ((await lstat(path).catch(() => null))?.isSymbolicLink())
      throw new Error(`${file} is a link`)
  }
  return path
}

async function readYaml(root: string, file: string) {
  const text = await readFile(await yamlPath(root, file), "utf8")
  return {
    text,
    version: createHash("sha256").update(text).digest("hex"),
    problem: yamlProblem(file, text),
  }
}

/** Whether the collection is one from before auth was inherited. */
async function isOld(root: string) {
  const settings = await loadSettings(root).catch(() => null)
  // From the text, when the settings are the file with the problem.
  const text = settings
    ? ""
    : await readFile(join(root, "settings.yml"), "utf8").catch(() => "")
  const version =
    settings?.schemaVersion ??
    Number(/^schema_version:\s*(\d+)/m.exec(text)?.[1] ?? 1)
  return version < AUTH_INHERITANCE_VERSION
}

/**
 * The file that the upgrade of an old collection waits for. It changes how auth
 * is inherited, and needs all files.
 */
async function upgradeBlocker(root: string, broken: string[]) {
  if (broken.length && (await isOld(root)))
    return broken.find((file) => file === "settings.yml") ?? broken[0]
}

/**
 * The root of a collection for reading or changing what is in it. Until its
 * upgrade, "inherit" and "none" mean something else, so a draft from before
 * could later go out with the credentials of its folder.
 */
async function upgradedRoot(dir: string): Promise<string> {
  const root = await requireCollectionRoot(dir)
  const settings = await loadSettings(root).catch(() => null)
  if ((settings?.schemaVersion ?? 1) >= AUTH_INHERITANCE_VERSION) return root
  const { fileErrors } = await loadCollectionFiles(root, { loadScripts: false })
  const file = await upgradeBlocker(
    root,
    fileErrors.map(({ file }) => file),
  )
  if (file) throw new Error(`${file} has a problem`)
  return root
}

/**
 * The collection for sending a request, without the files that have a problem.
 * Refuses when it would go out with other auth or headers: without those of a
 * folder around it or of the settings, or with inherited ones that a collection
 * gets only after its upgrade, which waits for all files. A script cannot reach
 * what is in a folder with a problem either.
 */
async function collectionFor(root: string, id: string): Promise<Collection> {
  const { collection, fileErrors } = await loadCollectionFiles(root)
  const isBroken = new Set(fileErrors.map(({ file }) => file))
  const names = id.split("/")
  const needed = [
    "settings.yml",
    await upgradeBlocker(root, [...isBroken]),
    ...names
      .slice(1)
      .map((_, at) => `${names.slice(0, at + 1).join("/")}/folder.yml`),
  ].find((file) => file && isBroken.has(file))
  if (needed) throw new Error(`${needed} has a problem`)
  const complete = (items: CollectionItem[]): CollectionItem[] =>
    items
      .filter(
        ({ type, data }) =>
          type === "request" || !isBroken.has(`${data.path}/folder.yml`),
      )
      .map((item) =>
        item.type === "request"
          ? item
          : {
              ...item,
              data: { ...item.data, children: complete(item.data.children) },
            },
      )
  return { ...collection, items: complete(collection.items) }
}

/** Whether a path is a folder, or in it. */
function contains(folder: string, path: string): boolean {
  const inside = relative(folder, path)
  return (
    !isAbsolute(inside) && inside !== ".." && !inside.startsWith(`..${sep}`)
  )
}

/** Refuses to move a file that something uses by its path: a script, or a certificate of the settings. */
async function assertUnusedFiles(
  root: string,
  { items, name, scripts, tests }: Collection,
  folder: string,
) {
  const { tls } = await loadSettings(root)
  const target = join(root, folder)
  const realTarget = await realpath(target)
  // A link outside of the folder can lead into it.
  const isInside = async (path: string) =>
    contains(target, path) ||
    contains(realTarget, await realpath(path).catch(() => path))
  for (const file of [
    tls?.caBundle,
    ...(tls?.clientCertificates ?? []).flatMap((it) => [
      it.certFile,
      it.keyFile,
    ]),
  ])
    if (file && (await isInside(resolveTlsPath(file, root))))
      throw new Error(
        `The settings of the collection use ${file}, which would move too. Change its path first.`,
      )
  const visit = async (owner: string, { scripts, tests }: ScriptFields) => {
    for (const source of [scripts?.pre, scripts?.post, tests])
      if (
        source &&
        isExternalScriptSource(source) &&
        (await isInside(join(root, source)))
      )
        throw new Error(
          `${owner} runs the script ${source}, which would move too. Change its path first.`,
        )
  }
  const visitAll = async (items: CollectionItem[]) => {
    for (const { type, data } of items) {
      await visit(`"${data.name}"`, data)
      if (type === "folder") await visitAll(data.children)
    }
  }
  await visit(`The collection ${name}`, { scripts, tests } as ScriptFields)
  await visitAll(items)
}

/** Writes only the `seq` of a request or folder, and keeps its comments when it can. */
async function savePlace(root: string, place: string, seq?: number) {
  const same = (one: unknown, other: unknown) =>
    JSON.stringify(one) === JSON.stringify(other)
  const keeps = (check: () => boolean) => {
    try {
      return check()
    } catch {
      return false
    }
  }
  if (!place.endsWith("/")) {
    const { version: was, ...open } = await readRequest(root, place)
    const request = { ...open.request, seq }
    const text = withSeq("request", open.text, seq)
    await saveRequest(root, request, {
      text: keeps(() => same(lang.parseRequest(place, text), request))
        ? text
        : undefined,
    })
    return was
  }
  const path = place.slice(0, -1)
  const { version: was, ...open } = await readFolder(root, path)
  const folder = { ...open.folder, seq }
  const text = withSeq("folder", open.text, seq)
  await saveFolder(
    root,
    folderOf(folder),
    keeps(() => same(parseFolderFields(path, text), folder)) ? text : undefined,
  )
  return was
}

async function assertNewEnvironment(dir: string, name: string) {
  if (!name) throw new Error("Environment name is required")
  if ((await env.listEnvironments(dir)).includes(name))
    throw new Error(`An environment named "${name}" already exists`)
}

// "requests.send: ..." names the function, which means nothing in a window.
const plainMessage = (error: unknown) =>
  errorMessage(error).replace(/^[a-z]+\.[a-zA-Z]+: /, "")

const exists = (path: string) =>
  access(path).then(
    () => true,
    () => false,
  )

/** noodle has no working folder that the user knows, so a path must be complete. */
function fullPath(path: string) {
  const full = expandUserPath(path.trim())
  if (!isAbsolute(full))
    throw new Error("Enter a full path, or one that starts with @/")
  return full
}

/** Where an export goes. It never replaces an earlier one. */
function exportPath(root: string, format: ExportFormat, folder: string) {
  const name = basename(root)
  const target = (name: string) =>
    getExportTargetPath(fullPath(folder), name, format)
  let path = target(name)
  for (
    let count = 2;
    // Also an empty folder, or a link whose target is gone.
    lstatSync(path, { throwIfNoEntry: false });
    count++
  )
    path = target(`${name}-${count}`)
  return path
}

const folderTags = (
  items: CollectionItem[],
  around: string[] = [],
): [string, Set<string>][] =>
  items.flatMap((item) => {
    if (item.type === "request") return []
    const { path, tags = [], children } = item.data
    const all = [...around, ...tags]
    return [[`${path}/`, new Set(all)], ...folderTags(children, all)]
  })

/** The requests in a folder, and the environment whose results count. */
interface ActivityParams {
  dir: string
  path: string
  environment?: string
  requests: ChildRequest[]
}

export function createServer(
  emit: (event: ServeEvent | RunEvent) => void,
  configDir = getNoodleConfigDir(),
) {
  const systemProxy = takeSystemProxyFromEnv()
  const sends = new Map<number, AbortController>()
  let installing: ReturnType<typeof installNoodleSkill> | undefined
  /** That of the app: an import never uses the proxy of the open collection. */
  const appProxyPolicy = async () => {
    const { proxy } = loadConfig(configDir)
    return resolveProxyPolicy({
      appProxy: proxy,
      appCredentials: await loadAppProxyCredentials(proxy),
      systemProxy,
    })
  }
  /** The last body of each request, and where it was saved. */
  const bodies = new Map<string, { bytes: Uint8Array; saved?: string }>()
  const bodyKey = (root: string, id: string) => `${root}\n${id}`
  const bodyOf = async ({ dir, id }: { dir: string; id: string }) => {
    const body = bodies.get(bodyKey(await requireCollectionRoot(dir), id))
    if (!body)
      throw new Error("The response is no longer here. Send the request again.")
    return body
  }

  /** After a request moved: its last body and its history follow it. */
  async function followMove(root: string, id: string, newId: string) {
    const body = bodies.get(bodyKey(root, id))
    bodies.delete(bodyKey(root, id))
    if (body) bodies.set(bodyKey(root, newId), body)
    await moveTimeline(root, id, newId)
  }

  /** Keeps the bytes of a body, and says what can be done with them. */
  function keepBody(
    root: string,
    request: Request,
    response: Response,
    cancelled: boolean,
  ): ResponseFile | undefined {
    const { bodyBytes: bytes, bodyKind, headers } = response
    const isText = bodyKind !== "binary"
    if (!bytes?.length) return
    const complete = !cancelled && !response.bodyTruncated
    if (complete) bodies.set(bodyKey(root, request.id), { bytes })
    const name = suggestedResponseFilename(response, request.name)
    // An SVG is a picture too; other texts only show as they are.
    if (isText && responseContentType(headers) !== "image/svg+xml")
      return { name, complete }
    return {
      name,
      preview: complete ? responsePreview(bytes, headers) : undefined,
      details: responseMetadataText(response, request.name),
      complete,
      copyError: isText ? undefined : binaryCopyError(response, cancelled),
    }
  }
  /** Writes a file that the user chose, which no longer has the response that was saved there. */
  async function writeChosen(path: string, bytes: Uint8Array, replace = false) {
    if (replace) {
      // The old file stays until the new one is complete.
      const part = join(dirname(path), `.${randomUUID()}.part`)
      try {
        await saveResponseFile(part, bytes)
        await replaceFile(part, path)
      } catch (error) {
        await rm(part, { force: true })
        throw error
      }
    } else await saveResponseFile(path, bytes)
    for (const body of bodies.values())
      if (body.saved === path) body.saved = undefined
  }

  async function saveText(file: string, text: string, replace?: boolean) {
    const path = resolve(expandUserPath(file))
    await writeChosen(path, new TextEncoder().encode(text), replace)
    return { path }
  }

  async function activityOf(params: ActivityParams) {
    const root = await requireCollectionRoot(params.dir)
    for (const { id } of params.requests) validateId(id)
    const { timelineMaxEntries = DEFAULT_TIMELINE_MAX_ENTRIES } =
      await loadSettings(root)
    const environment = params.environment ?? null
    const histories = await loadHistories(
      root,
      activityRequests(params.requests, params.path.length + 1),
    )
    const activity = computeFolderActivity(
      histories,
      environment,
      timelineMaxEntries,
    )
    return { histories, activity, environment }
  }

  /** Whether secrets can be stored for a collection. Reading them must not add an ID to its file. */
  async function hasCollectionId(root: string) {
    if ((await loadSettings(root)).collectionId) return true
    if (!existsSync(join(root, ".noodle", "collection-id"))) return false
    // The file lost its ID; the next send would use the old one again.
    await withRequestLock(root, () => ensureCollectionId(root))
    return true
  }

  /** The OAuth 2 auth that is used there, also an inherited one. */
  async function tokenOwner({ dir, id, auth }: TokenParams) {
    const root = await requireCollectionRoot(dir)
    // Without its URL and headers, whose problems say nothing about the token.
    const owner: Request = {
      id,
      name: id,
      method: "GET",
      url: "",
      timeout: 0,
      headers: {},
      params: [],
      auth,
    }
    const request = mergeFolderOverrides(
      owner,
      await collectionFor(root, id),
      id,
    )
    if (request.auth?.type !== "oauth2")
      throw new Error("This auth is not OAuth 2.0")
    return { root, request, auth: request.auth }
  }

  /** The same with its values. A secret in the environment needs the ID of the collection. */
  async function tokenAuth(params: TokenParams) {
    const { root, request } = await tokenOwner(params)
    const values = await environmentFor(root, params.environment)
    const { auth } = substitute(request, values ?? { name: "", vars: {} })
    return { auth: auth as OAuth2Auth, values }
  }

  /** What the last run of each collection sent and got. */
  const runEntries = new Map<string, Map<string, RunEntry>>()
  /** The last import that was previewed, for writing it, and what was read for it. */
  let previewed:
    | { id: number; source: string; loaded: LoadedSource; plan: ImportPlan }
    | undefined
  /** Starts its worker at the first script, which takes a slow computer more than 5 seconds. */
  const scripts = createScriptDiagnostics(undefined, 15_000)

  /** In the list of both apps, unless it is there already. `done` is what worked before. */
  const addToList = (path: string, done: string) =>
    changeConfig(configDir, (config) => ({
      ...config,
      collections: [...new Set([...config.collections, path])],
    })).catch((error) => {
      throw new Error(
        `${done} ${path}, but it could not be added to the list: ${errorMessage(error)}`,
        { cause: error },
      )
    })

  let lastChange: Promise<unknown> = Promise.resolve()
  /** One at a time, because a login is in the vault and its use in the file. */
  const changeApp = (
    change: (config: NoodleConfig) => NoodleConfig,
    secrets: (config: NoodleConfig) => SecretMutation[],
  ) => {
    const done = lastChange.then(() =>
      applySettingsSecretTransaction(secrets(loadConfig(configDir)), () =>
        changeConfig(configDir, change),
      ),
    )
    lastChange = done.catch(() => {})
    return done
  }
  /** Before a save, when the settings ask for it. What cannot be formatted stays as it is. */
  const formatted = async <T extends Parameters<typeof formatCodeFields>[0]>(
    fields: T,
  ): Promise<{ fields: T; warning?: string }> => {
    if (!loadConfig(configDir).format_on_save) return { fields }
    const { fields: next, failed } = await formatCodeFields(fields, scripts)
    return {
      fields: next,
      warning: failed
        ? "Saved, but the scripts could not be formatted"
        : undefined,
    }
  }

  /** Changes the jar of a collection, and fails unless that is saved. */
  async function changeJar(
    dir: string,
    change: (jar: CollectionCookieJar) => unknown,
  ) {
    const root = await requireCollectionRoot(dir)
    // The jar has the name of the ID, which a change of the settings must not lose.
    await withRequestLock(root, () => ensureCollectionId(root))
    const settings = await loadSettings(root)
    const { jar, warnings } = await cookieJarFor(root, settings, configDir)
    if (!jar) throw new Error(warnings[0] ?? "The cookie jar is off")
    try {
      await change(jar)
    } finally {
      await jar.close() // This saves it.
    }
  }

  async function send(
    params: { dir: string; request: Request; environment?: string },
    id: number,
  ): Promise<SendResult> {
    const { request } = params
    const controller = new AbortController()
    sends.set(id, controller)
    const sentAt = Date.now()
    const warnings: string[] = []
    let result: SendResult | undefined
    let cookieAccess: Awaited<ReturnType<typeof cookieJarFor>> | undefined
    let network: NetworkEvent[] = []
    let receivedAt: number | undefined
    const readLive = createLiveBody()
    let textLength = 0
    let size = 0
    let isCut = false
    let unsent: ServeEvent | undefined
    let reportTimer: ReturnType<typeof setTimeout> | undefined
    // What arrives during the wait is reported after it, so that a stream that
    // pauses never leaves its last part out.
    const report = () => {
      reportTimer = undefined
      if (!unsent) return
      const message = unsent
      unsent = undefined
      emit(message)
      reportTimer = setTimeout(report, livePublishMs(textLength))
    }
    const onBodyProgress = (progress: BodyProgress) => {
      receivedAt ??= Date.now()
      const { text, events } = readLive(progress)
      const { status, statusText, headers, bytes, truncated } = progress
      const isFirst = progress.chunks === 0
      if (!isCut) size = Math.min(bytes, STREAM_RETAIN_LIMIT)
      isCut = truncated
      unsent ??= {
        event: "progress",
        id,
        ...(isFirst && {
          head: {
            status,
            statusText,
            headers,
            contentType: responseContentType(headers),
            sentHeaders: progress.sentHeaders,
            sentCookies: progress.sentCookies,
            cookies: progress.cookies,
            receivedAt,
            network,
          },
        }),
        bytes,
        size,
        events: [],
        truncated,
      }
      unsent.bytes = bytes
      unsent.size = size
      unsent.truncated = truncated
      if (text !== undefined) unsent.text = (unsent.text ?? "") + text
      for (const event of events) unsent.events.push(event)
      textLength += text?.length ?? 0
      if (!reportTimer) report()
    }
    try {
      const root = await requireCollectionRoot(params.dir)
      validateId(request.id)
      bodies.delete(bodyKey(root, request.id))
      const collection = await collectionFor(root, request.id)
      const settings = await loadSettings(root)
      const environment = await environmentFor(root, params.environment)
      const proxyPolicy = await proxyPolicyFor(
        root,
        settings,
        false,
        systemProxy,
        configDir,
      )
      const tlsPolicy = await tlsPolicyFor(root, settings, false)
      cookieAccess = await cookieJarFor(root, settings, configDir)
      const runScope = new RunScope()
      const lifecycle = await executeRequestLifecycle({
        request,
        runScope,
        environment,
        collection,
        requestPath: request.id,
        scriptSources: createScriptSourceResolver(root, true),
        consoleTiming: true,
        persistScriptChanges: (intents) =>
          persistScriptChanges(intents, environment?.name, root),
        persistCaptures: (prepared, rawCaptures, execution) =>
          persistResponseCaptures(
            prepared,
            rawCaptures,
            execution,
            environment?.name,
            root,
          ),
        transport: {
          signal: controller.signal,
          proxyPolicy,
          tlsPolicy,
          cookies: cookieAccess.jar,
          collectionDir: root,
          oauthMode: "interactive",
          maxStreamBytes: STREAM_RETAIN_LIMIT,
          onNetworkEvent: (events) => {
            network = events
          },
          onBodyProgress,
        },
      })
      // The answer has all of it.
      clearTimeout(reportTimer)
      const response =
        lifecycle.status === "error" ? undefined : lifecycle.response
      const { execution } = lifecycle
      const historyLimit =
        settings.timelineMaxEntries ?? DEFAULT_TIMELINE_MAX_ENTRIES
      const save = async () => {
        if (historyLimit === 0) return
        // The proxy in use is covered by the lifecycle; the global one may differ.
        const appProxy = await loadAppProxyCredentials(
          loadConfig(configDir).proxy,
        )
        // shortcut: history is locked only inside this process, so two apps that send
        // the same request at the same moment can lose its history; use acquireFileLock.
        await saveTimelineEntry(
          root,
          request.id,
          buildTimelineEntry(
            lifecycle.request,
            lifecycle.status === "done"
              ? { status: "done", response: lifecycle.response, execution }
              : {
                  status: lifecycle.status,
                  error: lifecycle.error,
                  response,
                  execution,
                },
            environment?.name,
            environment,
            [
              ...Object.values(appProxy).filter(Boolean),
              ...lifecycle.secretValues,
              ...runScope.secretValues(),
            ],
            lifecycle.prepared !== undefined,
          ),
          historyLimit,
          sentAt,
        )
      }
      await save().catch(() => warnings.push("Failed to save request history"))
      result = {
        status: lifecycle.status,
        ...(lifecycle.status !== "done" && {
          error: plainMessage(lifecycle.error),
        }),
        ...(response && {
          response: {
            ...response,
            receivedAt,
            size: responseByteSize(response),
            contentType: responseContentType(response.headers),
            file: keepBody(
              root,
              request,
              response,
              lifecycle.status === "cancelled",
            ),
          },
        }),
        network:
          response?.network ??
          (lifecycle.status !== "done"
            ? (lifecycle.error as { network?: NetworkEvent[] }).network
            : undefined),
        execution,
        executionStatus: executionStatus(execution),
        warnings,
      }
      return result
    } finally {
      clearTimeout(reportTimer)
      // Closing writes the jar, so only then it is known whether that worked.
      await closeCookieJar(cookieAccess?.jar)
      if (result && cookieAccess?.status.state === "unavailable")
        result.cookieProblem = "unread"
      else if (result && cookieAccess?.jar?.status.state === "unavailable")
        result.cookieProblem = "unsaved"
      else if (
        result &&
        cookieAccess?.jar?.status.state === "plaintext-warning"
      )
        result.cookieProblem = "unencrypted"
      sends.delete(id)
    }
  }

  const methods = {
    async settings() {
      const config = loadConfig(configDir)
      const { theme, layout, collections } = config
      return {
        version: pkg.version,
        /** Shortens the paths that people read. */
        home: homedir(),
        theme,
        theme_mode: config.theme_mode ?? "dark",
        layout,
        confirm_undo_all: config.confirm_undo_all,
        format_on_save: config.format_on_save ?? false,
        gui_shortcuts: config.gui_shortcuts ?? true,
        gui_font_size: config.gui_font_size ?? FONT_SIZE.default,
        gui_last_status: config.gui_last_status ?? false,
        gui_git_changes: config.gui_git_changes ?? false,
        gui_wrap_lines: config.gui_wrap_lines ?? false,
        ...changedKeybinds(configDir),
        collections: await Promise.all(
          collections.map(async (path) => ({
            path,
            name:
              (await loadSettings(path).catch(() => null))?.name ??
              basename(path),
          })),
        ),
      }
    },

    // shortcut: a running TUI keeps its own copy of the config, and its next change
    // replaces this one; watch the file when themes are shared live.
    async configure(
      change: Partial<
        Pick<
          NoodleConfig,
          | "theme"
          | "theme_mode"
          | "layout"
          | "confirm_undo_all"
          | "format_on_save"
          | "gui_shortcuts"
          | "gui_font_size"
          | "gui_last_status"
          | "gui_git_changes"
          | "gui_wrap_lines"
          | "external_editor"
          | "proxy"
        >
      >,
    ) {
      const { theme, layout, confirm_undo_all, format_on_save } = change
      const { theme_mode, gui_shortcuts, external_editor, proxy } = change
      const { gui_font_size, gui_last_status, gui_git_changes } = change
      const { gui_wrap_lines } = change
      await changeApp(
        (config) => ({
          ...config,
          ...(theme && { theme }),
          ...(theme_mode && { theme_mode }),
          ...(layout && { layout }),
          ...(confirm_undo_all !== undefined && { confirm_undo_all }),
          ...(format_on_save !== undefined && { format_on_save }),
          ...(gui_shortcuts !== undefined && { gui_shortcuts }),
          ...(gui_font_size !== undefined && { gui_font_size }),
          ...(gui_last_status !== undefined && { gui_last_status }),
          ...(gui_git_changes !== undefined && { gui_git_changes }),
          ...(gui_wrap_lines !== undefined && { gui_wrap_lines }),
          ...(external_editor && { external_editor }),
          ...(proxy && { proxy: withLogin(proxy, config.proxy) }),
        }),
        (config) =>
          proxy && losesLogin(proxy, config.proxy) ? noProxyLogin() : [],
      )
    },

    /** What only the settings show, because it looks at the disk and the vault. */
    async appSettings() {
      const { proxy, external_editor } = loadConfig(configDir)
      const editors = detectExternalEditors()
      return {
        editors: editors.map(({ id, label }) => ({ id, label })),
        editor: resolveExternalEditor(external_editor, editors)?.id,
        proxy,
        ...(await storedPassword(loadAppProxyCredentials(proxy))),
      }
    },

    async collectionSettings({ dir }: { dir: string }) {
      const root = await requireCollectionRoot(dir)
      const settings = await loadSettings(root)
      return {
        ...settings,
        ...(await storedPassword(
          loadCollectionProxyCredentials(root, settings.proxy),
        )),
      }
    },

    /** What the jar of a collection has saved. */
    async cookies({ dir }: { dir: string }) {
      const root = await requireCollectionRoot(dir)
      const { cookies } = await loadSettings(root)
      // Without an ID nothing was saved.
      if (cookies?.enabled !== false && !(await hasCollectionId(root)))
        return { state: "encrypted" as const, warnings: [], cookies: [] }
      return cookieList(root, configDir)
    },

    /** Adds a cookie, or changes the one that was `before`. */
    async saveCookie(params: {
      dir: string
      before?: Pick<CookieListItem, "domain" | "path" | "name">
      cookie: CookieListItem
    }) {
      const { before } = params
      const { expires, ...rest } = params.cookie
      const cookie = { ...rest, expires: expires ? new Date(expires) : null }
      await changeJar(params.dir, async (jar) => {
        jar.put(cookie) // Refuses a wrong one before anything is deleted.
        if (!before) return
        await jar.deleteCookie(before.domain, before.path, before.name)
        // Again, because noodle can store it under the same name as before.
        jar.put(cookie)
      })
    },

    async removeCookies({
      dir,
      target,
    }: {
      dir: string
      target: CookieTarget
    }) {
      await changeJar(dir, (jar) =>
        target === "all"
          ? jar.clear()
          : "name" in target
            ? jar.deleteCookie(target.domain, target.path, target.name)
            : jar.deleteDomain(target.domain),
      )
    },

    /** Keeps the file of a jar that cannot be read as a backup, and starts an empty one. */
    async resetCookies({ dir }: { dir: string }) {
      let backupPath: string | undefined
      await changeJar(dir, async (jar) => {
        const { status } = jar
        // It can be readable again by now, and then its cookies stay.
        if (status.state !== "unavailable") return
        // Another noodle only uses it at the moment.
        if (status.error.code === "lock-timeout") throw status.error
        backupPath = (await jar.reset()).backupPath
      })
      return { backupPath }
    },

    /** Saves only what it names, so another change in the file stays. */
    async changeCollection(params: { dir: string; change: CollectionChange }) {
      const root = await upgradedRoot(params.dir)
      const { tls, ...rest } = params.change
      const fields: CollectionFields = Object.fromEntries(
        Object.entries(rest).map(([name, value]) => [name, value ?? undefined]),
      )
      const before = await loadSettings(root)
      const { fields: change, warning } = await formatted(fields)
      await changeSettings(
        root,
        (settings) => ({
          ...settings,
          ...change,
          ...("proxy" in change && {
            proxy: withLogin(change.proxy, settings.proxy),
          }),
          ...(tls && {
            tls: {
              ...settings.tls,
              ...tls,
              caBundle:
                "caBundle" in tls
                  ? tls.caBundle?.trim() || undefined
                  : settings.tls?.caBundle,
            },
          }),
        }),
        ({ proxy }) =>
          "proxy" in change && losesLogin(change.proxy, proxy)
            ? noProxyLogin(root)
            : [],
      )
      const limitOf = ({ timelineMaxEntries }: CollectionFields) =>
        timelineMaxEntries ?? DEFAULT_TIMELINE_MAX_ENTRIES
      if (
        !("timelineMaxEntries" in change) ||
        limitOf(change) >= limitOf(before)
      )
        return { warning }
      // The setting is saved, so this must not look like a failed save.
      return pruneTimeline(root, limitOf(change)).then(
        () => ({ warning }),
        () => ({
          warning: "Saved, but some older history could not be removed",
        }),
      )
    },

    /**
     * Stores the login of the proxy of the app or, with a collection, of that
     * one. What it does not name stays; an empty password is removed.
     */
    async saveProxyLogin(params: {
      dir?: string
      username?: string
      password?: string
    }) {
      const root = params.dir && (await requireCollectionRoot(params.dir))
      const { username, password } = params
      const secrets = ({ proxy }: { proxy?: AnyProxy }) => {
        if (proxy?.mode !== "custom")
          throw new Error("Enter the proxy URL first")
        if (username !== undefined ? !username : !proxy.auth)
          throw new Error("Enter a username")
        return [
          ...(username ? [proxySecret(root, "proxy:username", username)] : []),
          // A new login never gets a password that an older one left behind.
          ...(password !== undefined || !proxy.auth
            ? [proxySecret(root, "proxy:password", password)]
            : []),
        ]
      }
      const login = <T extends AnyProxy>(proxy: T): T =>
        proxy?.mode === "custom" ? { ...proxy, auth: true } : proxy
      if (root)
        return void (await changeSettings(
          root,
          (settings) => ({ ...settings, proxy: login(settings.proxy) }),
          secrets,
        ))
      await changeApp(
        (config) => ({ ...config, proxy: login(config.proxy) }),
        secrets,
      )
    },

    async removeProxyLogin({ dir }: { dir?: string }) {
      const root = dir && (await requireCollectionRoot(dir))
      const logout = <T extends AnyProxy>(proxy: T): T =>
        proxy?.mode === "custom" ? { ...proxy, auth: undefined } : proxy
      if (root)
        return void (await changeSettings(
          root,
          (settings) => ({ ...settings, proxy: logout(settings.proxy) }),
          () => noProxyLogin(root),
        ))
      await changeApp(
        (config) => ({ ...config, proxy: logout(config.proxy) }),
        () => noProxyLogin(),
      )
    },

    /**
     * Changes a client certificate, adds one without `shown`, or removes it when
     * `change` is null. An empty passphrase is removed. Returns what is saved.
     */
    async changeCertificate(params: {
      dir: string
      /** As the window shows it, because its place in the list can have changed. */
      shown?: ClientCertificateProfile
      /** Its place there, which only tells apart those that are the same. */
      place?: number
      change: CertificateChange | null
      passphrase?: string
    }) {
      const root = await requireCollectionRoot(params.dir)
      const { shown, change } = params
      const placeIn = ({ tls }: CollectionSettings) => {
        const list = tls?.clientCertificates ?? []
        if (!shown) return list.length
        const text = JSON.stringify(shown)
        const isShown = (it?: ClientCertificateProfile) =>
          JSON.stringify(it) === text
        const { place: at = -1 } = params
        const place = isShown(list[at]) ? at : list.findIndex(isShown)
        if (place < 0)
          throw new Error("The certificates changed on disk. Try again.")
        return place
      }
      const value = change === null ? "" : params.passphrase
      const id = shown?.secretId ?? (value ? randomUUID() : undefined)
      const next =
        change &&
        checkedCertificate({
          host: "",
          certFile: "",
          keyFile: "",
          ...shown,
          ...change,
          port:
            (change.port === undefined ? shown?.port : change.port) ??
            undefined,
          secretId: value === "" ? undefined : id,
        })
      let place = 0
      let count = 0
      const { tls } = await changeSettings(
        root,
        (settings) => {
          place = placeIn(settings)
          const list = [...(settings.tls?.clientCertificates ?? [])]
          list.splice(place, 1, ...(next ? [next] : []))
          count = list.length
          return {
            ...settings,
            tls: { ...settings.tls, clientCertificates: list },
          }
        },
        (settings) => {
          placeIn(settings) // Before the vault changes.
          return id && value !== undefined ? [passphrase(root, id, value)] : []
        },
      )
      const saved = tls?.clientCertificates ?? []
      // One without any text is not saved, and another one has its place.
      return next && saved.length === count ? saved[place] : undefined
    },

    /** Gives an action another key, or its default one again without a key. */
    async saveKeybind(params: { name: KeybindName; key?: string }) {
      const { name } = params
      if (!Object.hasOwn(Definitions, name) || Definitions[name].fixed)
        throw new Error("This key cannot be changed")
      const key = params.key ?? Definitions[name].default
      const keybinds = readKeybinds(configDir)
      if (params.key !== undefined) {
        const parts = key.split("+")
        const last = parts.pop()!
        // Both apps share the file, so the terminal app must know the key too.
        const known = keyEventToBinding({
          name: last,
          ctrl: parts.includes("ctrl"),
          shift: parts.includes("shift"),
          option: parts.includes("alt"),
          meta: false,
          super: false,
          hyper: false,
        })
        if (known !== key) throw new Error("This key cannot be used")
      }
      // Another action can have the default key by now.
      const other = key && findKeybindConflict(name, key, keybinds)
      if (other)
        throw new Error(`Already used by "${Definitions[other].description}"`)
      saveKeybinds(configDir, parseOverrides({ ...keybinds, [name]: key }))
    },

    /** Adds a collection to the list that both apps show. */
    async registerCollection({ path }: { path: string }) {
      const { collections } = loadConfig(configDir)
      const found = resolveCollectionRegistration(path, collections)
      if (!found.ok) throw new Error(found.error)
      await changeConfig(configDir, (config) => ({
        ...config,
        collections: [...config.collections, found.path],
      }))
      return { path: found.path }
    },

    /** Creates a collection with an example request. */
    async createCollection(params: { name: string; folder: string }) {
      const path = await createCollection(
        params.name.trim(),
        fullPath(params.folder),
      )
      await addToList(path, "Created")
      return { path }
    },

    /**
     * Adds the collection of a folder to the list. Another folder stays as it is:
     * `preview` then says what it would be as a collection.
     */
    async openFolder(params: { path: string }) {
      const path = resolve(fullPath(params.path))
      const found = await stat(path).catch(() => null)
      if (!found?.isDirectory())
        throw new Error(`${collapseUserPath(path)} is not a folder`)
      if (await isCollectionRoot(path)) {
        await addToList(path, "Found")
        return { path }
      }
      const signal = AbortSignal.timeout(OPEN_FOLDER_MS)
      const { collection, fileErrors } = await loadCollectionFiles(path, {
        migrate: false,
        loadScripts: false,
        signal,
      }).catch((error) => {
        if (!signal.aborted) throw error
        throw new Error(
          "This folder is too large. Choose the one with the requests.",
          { cause: error },
        )
      })
      return {
        path,
        preview: {
          tree: collectionTree(collection.items),
          /** The YAML files that are no requests. */
          others: fileErrors.length,
        },
      }
    },

    /** Makes a folder a collection, without changing the files in it. */
    async initCollection(params: { path: string }) {
      const path = await initCollection(fullPath(params.path))
      await addToList(path, "Initialized")
      return { path }
    },

    /**
     * Reads a file or link and says what importing it would create. Writes
     * nothing. `cancel` stops a download.
     */
    async previewImport(
      params: {
        source: string
        /** The open collection. */
        dir?: string
        into: "new" | "current"
        /** Where the new collection goes; without it, beside the open one. */
        folder?: string
        /** Only the target changed, so nothing is read again. */
        again?: boolean
      },
      id: number,
    ) {
      const controller = new AbortController()
      sends.set(id, controller)
      try {
        const root = params.dir && (await requireCollectionRoot(params.dir))
        if (params.into === "current" && !root)
          throw new Error("Open a collection first")
        if (params.into === "current") {
          // It could add auth to a folder with a request that cannot be read.
          const { fileErrors } = await loadCollectionFiles(root as string, {
            migrate: false,
            loadScripts: false,
          })
          if (fileErrors[0])
            throw new Error(`Fix ${fileErrors[0].file} before this import`)
        }
        const text = params.source.trim()
        const source = isImportUrl(text) ? text : fullPath(text)
        const { signal } = controller
        const loaded =
          params.again && previewed?.source === source
            ? previewed.loaded
            : await loadImportSource({
                source,
                signal,
                ...(isImportUrl(source) && {
                  proxyPolicy: await appProxyPolicy(),
                }),
              })
        const folder =
          params.folder ?? collapseUserPath(root ? dirname(root) : homedir())
        const plan = await planCollectionImport({
          values: {
            source,
            destination: params.into,
            parentDir: fullPath(folder),
          },
          collectionDir: root || undefined,
          // Drafts stay in the app, and an import replaces no file of theirs.
          hasUnsavedChanges: false,
          pending: { current: false },
          loaded,
        })
        signal.throwIfAborted()
        const { summary, result, error } = plan!
        previewed = { id, source, loaded, plan: plan! }
        return {
          /** For `writeImport`. */
          plan: id,
          name: summary.name,
          format: summary.format,
          tree: collectionTree(result.collection.items),
          environments: result.environments.map(({ name }) => name),
          warnings: (summary.warnings ?? []).map((warning) => ({
            path: warning.itemPath,
            message: warning.message,
            skipped: isSkippedItem(warning),
          })),
          counts: formatImportCounts({
            ...summary.counts,
            warnings: 0,
            skipped: 0,
          }),
          folder,
          /** The folder of a new collection. */
          creates: basename(summary.path),
          /** Why it cannot be written there. */
          error,
        }
      } finally {
        sends.delete(id)
      }
    },

    /** Writes what `previewImport` showed. A new collection gets into the list of both apps. */
    async writeImport({ plan: id }: { plan: number }) {
      if (previewed?.id !== id)
        throw new Error("This preview is out of date. Choose the file again.")
      const { plan } = previewed
      const { destination } = plan
      const { path, counts } =
        destination.kind === "current"
          ? await withRequestLock(destination.collectionDir, () =>
              writeImport(plan),
            )
          : await writeImport(plan)
      previewed = undefined
      let active: string | undefined
      if (destination.kind !== "current") {
        await addToList(path, "Imported to")
        // The first send needs its address, and there is no other choice to make.
        const [only, ...others] = plan.result.environments
        if (only && !others.length) {
          active = only.name
          await changeSettings(path, (settings) => ({
            ...settings,
            environment: active,
          }))
        }
      }
      return { path, counts: formatImportCounts(counts), active }
    },

    /** The name of the file or folder that an export would create. */
    async exportTarget(params: {
      dir: string
      format: ExportFormat
      folder: string
    }) {
      const root = await requireCollectionRoot(params.dir)
      return basename(exportPath(root, params.format, params.folder))
    },

    async exportCollection(params: {
      dir: string
      format: ExportFormat
      folder: string
    }) {
      const root = await requireCollectionRoot(params.dir)
      const { format, folder } = params
      const output = exportPath(root, format, folder)
      const { path } = await runExport({
        collection: root,
        format,
        output,
        keepExisting: true,
      })
      return { path }
    },

    /** Moves a collection in the list by some places, or takes it out; its files stay. */
    async moveCollection({ path, by }: { path: string; by: number | "out" }) {
      await changeConfig(configDir, (config) => {
        const from = config.collections.indexOf(path)
        if (from < 0) throw new Error("The collection is no longer in the list")
        const collections = config.collections.toSpliced(from, 1)
        if (by !== "out") collections.splice(Math.max(0, from + by), 0, path)
        return { ...config, collections }
      })
    },

    async setEnvironment(params: { dir: string; environment?: string }) {
      const root = await requireCollectionRoot(params.dir)
      const { environment } = params
      await environmentFor(root, environment)
      await changeSettings(root, (settings) => ({ ...settings, environment }))
    },

    async open({ dir }: { dir: string }) {
      const root = await requireCollectionRoot(dir)
      // Loading can upgrade the collection, so the settings are read after it.
      const { collection, fileErrors } = await loadCollectionFiles(root)
      const problems = fileErrors.map(({ file, message }) => ({
        file,
        message,
      }))
      const settings = problems.some(({ file }) => file === "settings.yml")
        ? {}
        : await loadSettings(root)
      return {
        /** The files that noodle cannot read. The tree has the others. */
        problems,
        /** The one to fix before anything else opens. */
        blocker: await upgradeBlocker(
          root,
          problems.map(({ file }) => file),
        ),
        tree: collectionTree(collection.items),
        environments: await Promise.all(
          (await listEnvironmentsWithColors(environmentsIn(root)))
            .toSorted((a, b) => byName(a.name, b.name))
            .map(async (item) => ({
              ...item,
              variables: await variableNames(root, item.name),
            })),
        ),
        environment: settings.environment,
        /** Of each request, and of each folder as "users/", with those of the folders around it. */
        tags: Object.fromEntries(
          [
            ...effectiveRequestTags(collection.items),
            ...folderTags(collection.items),
          ]
            .filter(([, tags]) => tags.size)
            .map(([id, tags]) => [id, [...tags]]),
        ) as Record<string, string[]>,
        auths: authsOf(collection),
        scripts: scriptsOf(collection),
        hooks: (settings.hooks ?? {}) as CollectionHooks,
        tlsVerify: settings.tls?.verify ?? true,
        lastRequest: await loadLastRequest(root),
        expandedFolders: [...(await loadExpandedFolders(root))],
        tabs: Object.fromEntries(await loadUIState(root)),
        folderTabs: Object.fromEntries(await loadFolderTabs(root)) as Record<
          string,
          FolderFieldKind
        >,
      }
    },

    // The TUI reads the same state, so either app reopens where the other left.
    async remember(params: {
      dir: string
      /** Its ID, or the path of a folder with a "/" at the end. */
      lastRequest?: string
      expandedFolders?: string[]
      /** The open tabs of these requests; the others keep theirs. */
      tabs?: Record<string, TabPrefs>
      folderTabs?: Record<string, FolderFieldKind>
    }) {
      const root = await requireCollectionRoot(params.dir)
      if (params.lastRequest !== undefined)
        await saveLastRequest(root, params.lastRequest)
      if (params.expandedFolders)
        await saveExpandedFolders(root, new Set(params.expandedFolders))
      if (params.tabs)
        await saveUIState(root, new Map(Object.entries(params.tabs)))
      if (params.folderTabs)
        await saveFolderTabs(root, new Map(Object.entries(params.folderTabs)))
    },

    async environment({ dir, name }: { dir: string; name: string }) {
      const root = await requireCollectionRoot(dir)
      return (await readEnvironment(root, name)).file
    },

    /**
     * What variables stand for, without those that are not defined. A secret
     * stays one: this does not read the vault.
     */
    async variableValues(params: {
      dir: string
      environment: string
      names: string[]
    }): Promise<Record<string, { value: string } | { secret: true }>> {
      const root = await requireCollectionRoot(params.dir)
      validateFilenameSegment(params.environment)
      const loaded = await loadWithoutVault(root, params.environment)
      const secrets = secretNames(loaded)
      const values: [string, { value: string } | { secret: true }][] = []
      for (const name of params.names) {
        if (secrets.includes(name)) values.push([name, { secret: true }])
        else if (Object.hasOwn(loaded.vars, name))
          values.push([name, { value: loaded.vars[name]! }])
      }
      return Object.fromEntries(values)
    },

    /** The value of one secret, for a person who asks to see it. */
    async revealSecret(params: { dir: string; name: string; secret: string }) {
      const root = await requireCollectionRoot(params.dir)
      const { draft } = await readEnvironment(root, params.name)
      const row = draft.varRows.find(({ key }) => key === params.secret)
      if (!row?.secret || !row.value)
        throw new Error(`"${params.secret}" has no stored value`)
      return row.value
    },

    // Without a version, the save replaces whatever is on disk.
    async saveEnvironment(params: {
      dir: string
      name: string
      draft: Pick<EnvironmentFile, "name" | "color" | "rows">
      version?: string
    }) {
      const root = await requireCollectionRoot(params.dir)
      const dir = environmentsIn(root)
      const { version } = params
      const from = params.name
      validateFilenameSegment(from)
      const to = params.draft.name.trim()
      if (!to) throw new Error("Environment name is required")
      let warning: string | undefined
      const saved = await env.withEnvironmentLock(dir, async () => {
        const read = (await exists(join(dir, `${from}.env`)))
          ? await readEnvironment(root, from)
          : null
        if (version !== undefined && read?.file.version !== version)
          throw new ServeError("The environment changed on disk.", "conflict")
        const original = read?.original ?? null
        if (to !== from) await assertNewEnvironment(dir, to)
        const varRows = params.draft.rows.map((row) => {
          const key = row.name.trim()
          if (!key) throw new Error("Enter a name for each variable")
          const before = original?.varRows.find((it) => it.key === row.origin)
          // Only the app knows which values it did not see: this row can have
          // become a secret on disk since then.
          const unseen = !!row.status && !row.value
          if (unseen && !before)
            throw new Error(`Enter the value of "${key}", which is gone`)
          const value = unseen ? before!.value : row.value
          const status = before?.secretStatus ?? "missing"
          return {
            id: before?.id ?? newVarId(),
            key,
            value,
            enabled: row.enabled,
            secret: row.type === "secret",
            secretStatus: !row.enabled
              ? ("disabled" as const)
              : status === "disabled"
                ? ("missing" as const)
                : status,
            valueChanged: before?.secret && value !== before.value,
          }
        })
        await saveEnvironmentDraft(
          dir,
          { name: to, color: params.draft.color, varRows },
          original,
        )
        return readEnvironment(root, to).catch(() => {
          // The save is done, so this must not look like a failed one.
          warning = `Saved ${to}, but its stored secrets could not be read`
          return readEnvironment(root, to, { resolveSecrets: false })
        })
      })
      if (to !== from) {
        // The rename is done, so a failure here must not look like a failed save.
        const activate = async () => {
          if ((await loadSettings(root)).environment === from)
            await changeSettings(root, (settings) => ({
              ...settings,
              environment: to,
            }))
        }
        await activate().catch(() => {
          warning = `Renamed ${from} to ${to}, but the settings could not be updated`
        })
        await renameTimelineEnvironment(root, from, to).catch(() => {
          warning = `Renamed ${from} to ${to}, but some saved history still has the old name`
        })
      }
      return { ...saved.file, warning }
    },

    async createEnvironment(params: {
      dir: string
      name: string
      color?: string
    }) {
      const root = await requireCollectionRoot(params.dir)
      const dir = environmentsIn(root)
      const name = params.name.trim()
      await assertNewEnvironment(dir, name)
      const { color } = params
      await env.saveEnvironment(
        dir,
        { name, vars: {}, color },
        { mode: "create" },
      )
      return { name }
    },

    async cloneEnvironment(params: {
      dir: string
      source: string
      name: string
      copySecrets: boolean
    }) {
      const root = await requireCollectionRoot(params.dir)
      const dir = environmentsIn(root)
      const name = params.name.trim()
      await assertNewEnvironment(dir, name)
      const { source, copySecrets } = params
      await cloneEnvironmentWithSecrets(dir, source, name, copySecrets)
      return { name }
    },

    async deleteEnvironment({ dir, name }: { dir: string; name: string }) {
      const root = await requireCollectionRoot(dir)
      const environments = environmentsIn(root)
      await deleteEnvironmentWithSecrets(environments, name)
      const settings = await loadSettings(root)
      if (settings.environment !== name) return
      const [environment] = (await env.listEnvironments(environments)).toSorted(
        byName,
      )
      await changeSettings(root, (settings) => ({ ...settings, environment }))
    },

    /** Why a JSON body would not be valid when sent; the values stay in noodle. */
    async bodyProblem(params: {
      dir: string
      environment?: string
      body: string
    }) {
      const { dir, environment, body } = params
      if (!environment) return validateJsonContent(body, null, true)
      const root = await requireCollectionRoot(dir)
      const loaded = await loadWithoutVault(root, environment)
      // A secret counts as a value that fits, because only the vault knows it.
      const secrets = secretNames(loaded).map((name) => [name, "0"])
      const vars = { ...loaded.vars, ...Object.fromEntries(secrets) }
      return validateJsonContent(body, { ...loaded, vars }, true)
    },

    async codeLanguages() {
      return CODE_LANGUAGES
    },

    /** The request as client code; secrets stay variables, also with an environment. */
    async generateCode(params: {
      dir: string
      request: Request
      language: string
      library: string
      /** Generates the values of the body, and fills in the plain variables of `environment`. */
      fill?: boolean
      environment?: string
    }) {
      const root = await requireCollectionRoot(params.dir)
      const { request, language, library, fill, environment } = params
      const target = getCodeTarget(language, library)
      if (!target) throw new Error(`Unknown code: ${language}, ${library}`)
      return generateCode(
        request,
        target,
        await collectionFor(root, request.id),
        fill && environment
          ? await loadWithoutVault(root, environment)
          : undefined,
        fill,
      ).code
    },

    /** The first problem of a script or of its file, without running it. */
    async scriptProblem(params: {
      dir: string
      /** Of the request, or the path of the folder; a collection has none. */
      id: string
      scope?: "request" | "folder" | "collection"
      phase: ScriptPhase
      source: string
    }): Promise<string | null> {
      const root = await requireCollectionRoot(params.dir)
      const { id, scope = "request", phase, source } = params
      if (source.startsWith("./") && !isExternalScriptSource(source))
        return "Use a .js file in the collection, like ./scripts/example.js"
      const { text } = await createScriptSourceResolver(root).resolve(source, {
        scope,
        scopeId: id,
        path:
          scope === "collection"
            ? "settings.yml"
            : scope === "folder"
              ? `${id}/folder.yml`
              : `${id}.yml`,
      })
      const syntax = await validateScriptSyntax(text)
      if (syntax)
        return `Line ${syntax.line ?? 1}: ${syntax.name}: ${syntax.message}`
      const { first, count } = await scripts.check(text, phase)
      if (!first) return null
      const more = count > 1 ? ` (+${count - 1} more)` : ""
      return `Line ${first.line}: ${first.message}${more}`
    },

    async scriptCompletions(params: {
      source: string
      phase: ScriptPhase
      cursor: number
      context: ScriptCompletionContext
      /** Also for a finished name, when a person asks for the list. */
      explicit: boolean
    }) {
      const { source, phase, cursor, context, explicit } = params
      return (await scripts.assist(source, phase, cursor, context, explicit))
        .items
    },

    /** How to call the function whose parentheses have the cursor. */
    async scriptCall(params: {
      source: string
      phase: ScriptPhase
      cursor: number
    }) {
      const { source, phase, cursor } = params
      return scripts.signature(source, phase, cursor)
    },

    /** What explains one completion, by its key. */
    async scriptCompletionDetails(params: {
      source: string
      phase: ScriptPhase
      cursor: number
      key: string
    }) {
      const { source, phase, cursor, key } = params
      return scripts.details(source, phase, cursor, key)
    },

    /** The changes that format a script, or null when it is not valid. */
    async formatScript(params: { source: string; phase: ScriptPhase }) {
      return scripts.format(params.source, params.phase)
    },

    /** The changes that format YAML, or null when it is not valid. */
    async formatYaml(params: { source: string }) {
      return scripts.format(params.source, "yaml")
    },

    /**
     * Files and folders that complete a path: an absolute one or `@/` below the
     * home folder, or with a collection, `./` to one of its scripts.
     */
    async paths(params: {
      value: string
      dir?: string
      setting?: PathSetting
    }) {
      const { value, dir, setting } = params
      if (dir !== undefined)
        return listPathCompletions(value, {
          kind: "file",
          relativeRoot: await requireCollectionRoot(dir),
          fileExtension: ".js",
        })
      const path = (setting ? value : value.replaceAll("$$", "$")).replaceAll(
        sep,
        "/",
      )
      const kind = setting === "folder" ? "directory" : "file"
      const { root } = parse(path)
      const items = root
        ? await listPathCompletions(`@/${path.slice(root.length)}`, {
            kind,
            root,
          })
        : await listPathCompletions(path, { kind })
      return items.map((item) => {
        const value = root ? root + item.value.slice(2) : item.value
        return { ...item, value: setting ? value : literalPath(value) }
      })
    },

    /**
     * The path of a chosen file as a request stores it: `@/` below the home
     * folder, or with a collection, `./` for one of its scripts.
     */
    async shortPath(params: {
      path: string
      dir?: string
      setting?: PathSetting
    }) {
      const { path, dir, setting } = params
      if (setting) return collapseUserPath(path)
      if (dir === undefined) return literalPath(collapseUserPath(path))
      const root = await realpath(await requireCollectionRoot(dir))
      const inside = relative(root, await realpath(path))
      const source = `./${inside.split(sep).join("/")}`
      if (
        isAbsolute(inside) ||
        inside.startsWith(`..${sep}`) ||
        !isExternalScriptSource(source)
      )
        throw new Error("Choose a .js file in the folder of the collection.")
      return source
    },

    async get({ dir, id }: { dir: string; id: string }) {
      return readRequest(await upgradedRoot(dir), id)
    },

    // Without a version, the save replaces whatever is on disk.
    async save(params: {
      dir: string
      request: Request
      version?: string
      /** The YAML of the request as it was typed, to write in place of its fields. */
      text?: string
    }) {
      const root = await upgradedRoot(params.dir)
      const { version, text } = params
      validateId(params.request.id)
      const { fields: request, warning } =
        text === undefined
          ? await formatted(params.request)
          : { fields: params.request }
      // Reject a draft that Noodle could not read back.
      lang.parseRequest(request.id, text ?? lang.serializeRequest(request))
      return withRequestLock(root, async () => {
        await assertUnchanged(root, request.id, version)
        await saveRequest(root, request, { text })
        return { ...(await readRequest(root, request.id)), warning }
      })
    },

    async create(params: {
      dir: string
      folder: string
      name: string
      request?: Partial<Omit<Request, "id" | "name">>
      /** A cURL command, in the place of the fields. */
      curl?: string
    }) {
      const root = await upgradedRoot(params.dir)
      const request: Request = {
        method: "GET",
        url: "",
        timeout: 0,
        followRedirects: true,
        maxRedirects: 5,
        headers: {},
        params: [],
        pathParams: [],
        auth: { type: "inherit" },
        bodyType: "none",
        body: "",
        ...params.request,
        ...(params.curl !== undefined && parseCurl(params.curl)),
        id: childPath(params.folder, params.name),
        name: params.name.trim(),
      }
      lang.parseRequest(request.id, lang.serializeRequest(request))
      await saveNew(root, request)
      return { id: request.id }
    },

    async createFolder(params: { dir: string; parent: string; name: string }) {
      const root = await upgradedRoot(params.dir)
      const path = childPath(params.parent, params.name)
      // Saving over a folder would drop its headers, auth, and scripts.
      if (await exists(join(root, path)))
        throw new Error(`"${path}" already exists`)
      await saveFolder(root, {
        id: path.slice(path.lastIndexOf("/") + 1),
        name: params.name.trim(),
        path,
        children: [],
      })
      return { path }
    },

    /** A file with a problem: its text, and what is wrong with it. */
    async yamlFile({ dir, file }: { dir: string; file: string }) {
      const root = await requireCollectionRoot(dir)
      return { ...(await readYaml(root, file)), old: await isOld(root) }
    },

    async yamlProblem({ file, text }: { file: string; text: string }) {
      return yamlProblem(file, text)
    },

    /**
     * Writes the text as it is, once noodle can read it. Without a version, over
     * whatever is there. An `old` text is from before the upgrade of its collection:
     * after it, a request without auth says so, or it would get that of its folder.
     */
    async saveYaml(params: {
      dir: string
      file: string
      text: string
      version?: string
      old?: boolean
    }) {
      const root = await requireCollectionRoot(params.dir)
      const { file, version } = params
      let { text } = params
      const problem = yamlProblem(file, text)
      if (problem) throw new Error(problem)
      await withRequestLock(root, async () => {
        if (version !== undefined) {
          const current = await readYaml(root, file).catch(() => null)
          if (current?.version !== version)
            throw new ServeError(`${file} changed on disk.`, "conflict")
        }
        const { kind, id } = yamlTarget(file)
        if (params.old && kind === "request" && !(await isOld(root))) {
          const explicit = withExplicitAuth(id, text)
          if (explicit === null)
            throw new Error(
              `Add "auth" to ${file}: the collection was upgraded, and without it the request would get the auth of its folder`,
            )
          text = explicit
        }
        const path = await yamlPath(root, file)
        await mkdir(dirname(path), { recursive: true })
        // Settings that are cut off could be valid, without auth or proxy.
        const part = join(dirname(path), `.${randomUUID()}.tmp`)
        try {
          const mode = await stat(path).then(
            (info) => info.mode & 0o777,
            () => undefined,
          )
          await writeFile(part, text, { mode })
          await replaceFile(part, path)
        } catch (error) {
          await unlink(part).catch(() => {})
          throw error
        }
      })
      return { version: createHash("sha256").update(text).digest("hex") }
    },

    /** Deletes a request that cannot be read, or the folder.yml of a folder, which stays. */
    async removeYaml({ dir, file }: { dir: string; file: string }) {
      const root = await requireCollectionRoot(dir)
      const { kind, id } = yamlTarget(file)
      if (kind === "settings")
        throw new Error("The settings of a collection cannot be deleted")
      await withRequestLock(root, async () => {
        if (kind === "request") await assertNotHook(root, id)
        await unlink(await yamlPath(root, file))
        bodies.delete(bodyKey(root, id))
      })
    },

    async folder({ dir, path }: { dir: string; path: string }) {
      return readFolder(await upgradedRoot(dir), path)
    },

    // Without a version, the save replaces whatever is on disk.
    async saveFolder(params: {
      dir: string
      folder: FolderFields
      version?: string
      /** The folder.yml as it was typed, to write in place of the fields. */
      text?: string
    }) {
      const root = await upgradedRoot(params.dir)
      const { text } = params
      const { path } = params.folder
      const { fields, warning } =
        text === undefined
          ? await formatted(params.folder)
          : { fields: parseFolderFields(path, text) }
      const folder = folderOf(fields)
      if (!folder.name) throw new Error("Enter a name for the folder")
      // Reject a draft that Noodle could not read back.
      parseFolderFields(path, lang.serializeFolder(folder))
      return withRequestLock(root, async () => {
        if (params.version !== undefined) {
          const current = await readFolder(root, path).catch(() => null)
          if (current?.version !== params.version)
            throw new ServeError("The folder changed on disk.", "conflict")
        }
        await saveFolder(root, folder, text)
        return { ...(await readFolder(root, path)), warning }
      })
    },

    /** Deletes a folder with everything inside. */
    async removeFolder({ dir, path }: { dir: string; path: string }) {
      const root = await requireCollectionRoot(dir)
      validateId(path)
      await withRequestLock(root, async () => {
        await assertNotHook(root, `${path}/`)
        await deleteFolder(root, path)
        for (const key of bodies.keys())
          if (key.startsWith(bodyKey(root, `${path}/`))) bodies.delete(key)
      })
    },

    // The version belongs to an open draft, which would hide a change on disk.
    async rename(params: {
      dir: string
      id: string
      name: string
      /** Where the request goes; without it, the request stays in its folder. */
      folder?: string
      request?: Partial<
        Pick<Request, "method" | "url" | "params" | "pathParams">
      >
      version?: string
    }) {
      const root = await requireCollectionRoot(params.dir)
      const { id } = params
      return withRequestLock(root, async () => {
        await assertUnchanged(root, id, params.version)
        const { request } = await readRequest(root, id)
        const { folder = parentOf(id) } = params
        const newId = childPath(folder, params.name)
        const renamed = {
          ...request,
          ...params.request,
          id: newId,
          name: params.name.trim(),
          // Its place was among the requests of the other folder.
          seq: folder === parentOf(id) ? request.seq : undefined,
        }
        lang.parseRequest(newId, lang.serializeRequest(renamed))
        if (newId === id) {
          await saveRequest(root, renamed)
          return { id }
        }
        await assertNotHook(root, id)
        await saveNew(root, renamed)
        await deleteRequest(root, id)
        return followMove(root, id, newId).then(
          () => ({ id: newId }),
          () => ({ id: newId, warning: "Its history could not be moved" }),
        )
      })
    },

    /**
     * Moves a request, or a folder with everything inside, to another place in
     * its folder or to another folder. A "/" ends the path of a folder.
     */
    async move(params: {
      dir: string
      from: string
      /** The folder where it goes; empty for the root. */
      parent: string
      /** The neighbor that comes next, null for the last place, or else its place by name. */
      before?: string | null
    }) {
      const root = await requireCollectionRoot(params.dir)
      const { from, parent, before } = params
      const isFolder = from.endsWith("/")
      const path = isFolder ? from.slice(0, -1) : from
      validateId(path)
      if (isFolder && `${parent}/`.startsWith(from))
        throw new Error("A folder cannot move into itself")
      const newPath = `${parent && `${parent}/`}${path.slice(path.lastIndexOf("/") + 1)}`
      validateId(newPath)
      const to = isFolder ? `${newPath}/` : newPath
      return withRequestLock(root, async () => {
        const collection = await filestore.loadCollection(root)
        const { items } = collection
        const moved = itemsIn(items, parentOf(path)).find(
          (item) => placeOf(item) === from,
        )
        if (!moved) throw new Error(`"${path}" is no longer there`)
        const order = itemsIn(items, parent).filter(
          (item) => item.type === moved.type && item !== moved,
        )
        const next = before
          ? order.findIndex((item) => placeOf(item) === before)
          : order.length
        if (next < 0) throw new Error(`"${before}" is no longer there`)
        if (to !== from) {
          await assertNotHook(root, from)
          if (isFolder) await assertUnusedFiles(root, collection, from)
          if (await exists(join(root, isFolder ? newPath : `${newPath}.yml`)))
            throw new Error(`"${newPath}" already exists`)
        }

        let warning: string | undefined
        if (to !== from) {
          const ids = isFolder
            ? [...effectiveRequestTags([moved]).keys()]
            : [from]
          if (isFolder) await rename(join(root, path), join(root, newPath))
          else {
            const { request, text } = await readRequest(root, from)
            // Only its owner may read a file with a password, also while it is new.
            const { mode } = await stat(requestPath(root, from))
            await saveNew(root, { ...request, id: to }, { text, mode })
            try {
              // A new file does not get all of them.
              await chmod(requestPath(root, to), mode)
              await deleteRequest(root, from)
            } catch (error) {
              // Never two of them, which would also stop the next try.
              await deleteRequest(root, to).catch(() => {})
              throw error
            }
          }
          for (const id of ids)
            await followMove(root, id, to + id.slice(from.length)).catch(() => {
              warning = "Moved, but not all of its history"
            })
        }

        order.splice(next, 0, moved)
        const seqs =
          before === undefined
            ? order.map((item) => (item === moved ? undefined : item.data.seq))
            : placesFor(
                order.map((item) => ({
                  // Its old place says nothing about the new one.
                  seq: item === moved ? undefined : item.data.seq,
                  name:
                    item.type === "folder"
                      ? item.data.name
                      : `${basename(item.data.id)}.yml`,
                })),
              )
        /** The files with another `seq`, and the version that each had before. */
        const requests: { was: string; file: OpenRequest }[] = []
        const folders: { was: string; file: FolderFile }[] = []
        try {
          for (const [index, item] of order.entries()) {
            if (item.data.seq === seqs[index]) continue
            const place = item === moved ? to : placeOf(item)
            const was = await savePlace(root, place, seqs[index])
            if (isFolder)
              folders.push({
                was,
                file: await readFolder(root, place.slice(0, -1)),
              })
            else requests.push({ was, file: await readRequest(root, place) })
          }
        } catch (error) {
          // The app still has to know what changed until here.
          warning = `The order could not be saved: ${plainMessage(error)}`
        }
        return { to, warning, requests, folders }
      })
    },

    async remove({ dir, id }: { dir: string; id: string }) {
      const root = await requireCollectionRoot(dir)
      requestPath(root, id)
      await withRequestLock(root, async () => {
        await assertNotHook(root, id)
        await deleteRequest(root, id)
        bodies.delete(bodyKey(root, id))
      })
    },

    /** What the Activity tab of a folder shows about the requests inside. */
    async folderActivity(params: ActivityParams) {
      const { histories, activity, environment } = await activityOf(params)
      return {
        ...activity,
        summary: activitySummary(activity),
        note: activity.onlyElsewhere
          ? elsewhereNote(environment).join(" ")
          : undefined,
        empty: histories.every(({ sends }) => sends?.length === 0),
      }
    },

    /** Writes what that tab shows as a table. */
    async exportActivity(
      params: ActivityParams & { file: string; replace?: boolean },
    ) {
      const { activity, environment } = await activityOf(params)
      return saveText(
        params.file,
        activityCsv(activity.requests, environment),
        params.replace,
      )
    },

    async timeline({ dir, id }: { dir: string; id: string }) {
      validateId(id)
      return loadTimeline(await requireCollectionRoot(dir), id)
    },

    /** For each request that was sent, the status of the last time, or 0 without a response. */
    async lastStatuses({ dir, ids }: { dir: string; ids: string[] }) {
      const root = await requireCollectionRoot(dir)
      ids.forEach(validateId)
      const statuses = await Promise.all(
        ids.map(async (id) => [id, await loadLastStatus(root, id)] as const),
      )
      return Object.fromEntries(
        statuses.filter((it): it is [string, number] => it[1] !== undefined),
      )
    },

    async gitChanges({ dir }: { dir: string }) {
      return gitChanges(await requireCollectionRoot(dir))
    },

    /** The YAML of a request in the last commit, or null, and now. */
    async gitVersions({ dir, id }: { dir: string; id: string }) {
      const root = await requireCollectionRoot(dir)
      const file = `${id}.yml`
      const { text } = await readYaml(root, file)
      return { before: await committedText(root, file), after: text }
    },

    async timelineBody(params: {
      dir: string
      id: string
      ref: TimelineBodyRef
    }) {
      validateId(params.id)
      return loadTimelineBody(
        await requireCollectionRoot(params.dir),
        params.id,
        params.ref,
      )
    },

    /** Writes an entry of the history, with both bodies. */
    async exportEntry(params: {
      dir: string
      id: string
      entry: TimelineEntry
      file: string
      replace?: boolean
    }) {
      const { dir, id, entry, file, replace } = params
      validateId(id)
      const text = await timelineEntryText(await requireCollectionRoot(dir), {
        ...entry,
        request: { ...entry.request, id },
      })
      return saveText(file, text, replace)
    },

    send,

    /** Runs the saved requests in order, and reports each step. `cancel` stops it. */
    async run(
      params: {
        dir: string
        environment?: string
        ids: string[]
        failFast: boolean
        delayMs: number
        dataPath?: string
      },
      id: number,
    ) {
      const { ids, failFast, delayMs } = params
      // Without any, it would run all.
      if (!ids.length) throw new Error("Select a request to run")
      // Before anything waits, so that a stop is never lost.
      const controller = new AbortController()
      sends.set(id, controller)
      const step = (step: RunStep) => emit({ event: "progress", id, step })
      const place = ({ id, stage, iteration }: RunPlace): RunPlace => ({
        id,
        stage,
        iteration,
      })
      const entries = new Map<string, RunEntry>()
      try {
        const root = await requireCollectionRoot(params.dir)
        const result = await collectionRun(
          root,
          // Empty for none: without it, the one of the settings would run.
          params.environment ?? "",
          undefined,
          false,
          systemProxy,
          false,
          ids,
          [],
          [],
          failFast,
          ({ requestId, iteration, entry }) => {
            // The last run stays until this one has something to show.
            runEntries.set(root, entries)
            entries.set(
              runResultKey(requestId, iteration),
              boundedRunnerEntry(entry),
            )
          },
          delayMs,
          params.dataPath && resolve(root, expandUserPath(params.dataPath)),
          true,
          {
            signal: controller.signal,
            source: "runner",
            maxStreamBytes: STREAM_RETAIN_LIMIT,
            onEvent: (event) => {
              if (event.type === "run-start")
                step({
                  type: "start",
                  requests: event.requestIds.map((id, index) => ({
                    id,
                    stage: event.stages?.[index],
                  })),
                  iterations: event.iterations,
                })
              else if (event.type === "request-start")
                step({ type: "sending", ...place(event) })
              else if (event.type === "request-skip")
                step({ type: "skipped", ...place(event) })
              else {
                const { ok, cancelled, response, durationMs = 0 } = event.result
                step({
                  type: "done",
                  ...place(event),
                  outcome: cancelled ? "cancelled" : ok ? "passed" : "failed",
                  status: response?.status,
                  timeMs: response?.timeMs ?? durationMs,
                })
              }
            },
          },
        )
        const { failure, summary, cancelled } = result
        if (failure)
          return {
            failure: failure.message.replace(
              "Run not started. No requests were sent.\n",
              "",
            ),
          }
        // A long run keeps only the start of what it got.
        const { details, result: retained } = retainRunnerSnapshot({
          configuration: {
            ...{ includeTags: [], excludeTags: [], failFast, delayMs },
            scope: null,
            selectedIds: ids,
            environmentName: params.environment ?? null,
            dataPath: params.dataPath ?? "",
            noProxy: false,
            insecure: false,
          },
          items: [],
          result,
          details: new Map(
            [...entries].map(([key, entry]) => [
              key,
              { requestId: entry.request.id, entry },
            ]),
          ),
        })
        for (const [key, { entry, retention, execution }] of details)
          entries.set(
            key,
            // Without its checks, only why it failed is left, as its error.
            retention && !execution
              ? { ...entry, resultsOmitted: true }
              : entry,
          )
        // Its warnings also say when it left something out.
        return {
          summary,
          warnings: retained.warnings,
          cancelled: !!cancelled,
        }
      } finally {
        sends.delete(id)
      }
    },

    /** What one request of the last run sent and got, redacted. */
    async runEntry(params: { dir: string } & RunPlace) {
      const root = await requireCollectionRoot(params.dir)
      const entry = runEntries
        .get(root)
        ?.get(runResultKey(params.id, params.iteration))
      if (!entry)
        throw new Error("The result is no longer here. Run the requests again.")
      return entry
    },

    /** Checks the whole data file of a run, and counts its rows. */
    async runData({ dir, path }: { dir: string; path: string }) {
      const root = await requireCollectionRoot(dir)
      const rows = await loadIterationData(expandUserPath(path), root).catch(
        (error) => {
          throw (error as NodeJS.ErrnoException).code === "ENOENT"
            ? new Error("This file does not exist")
            : error
        },
      )
      return { rows: rows.length }
    },

    /** The last body of a request, as base64. */
    async responseBytes(params: { dir: string; id: string }) {
      return Buffer.from((await bodyOf(params)).bytes).toString("base64")
    },

    async saveResponse(params: {
      dir: string
      id: string
      path: string
      /** The user agreed to replace the file. */
      replace?: boolean
    }) {
      const body = await bodyOf(params)
      const path = resolve(expandUserPath(params.path))
      await writeChosen(path, body.bytes, params.replace)
      body.saved = path
      return { path }
    },

    /** Saves one long value of a response: the bytes behind base64, or else its text. */
    async saveValue(params: {
      value: string
      path: string
      replace?: boolean
    }) {
      const large = describeLargeValue(params.value)
      if (!large) throw new Error("This value is not a large one")
      const path = resolve(expandUserPath(params.path))
      await writeChosen(path, largeValueBytes(large), params.replace)
      return { path }
    },

    /** Whether there is a token, without its value. Changes nothing. */
    async tokenStatus(params: TokenParams): Promise<TokenStatus> {
      const { root, auth } = await tokenOwner(params)
      return {
        inBrowser: /^(authorization_code|implicit)$/.test(auth.grant_type),
        token: (await hasCollectionId(root))
          ? await oauth2TokenStatus((await tokenAuth(params)).auth, root)
          : undefined,
      }
    },

    /** Gets a new token, if needed in the browser of the user. `cancel` stops it. */
    async fetchToken(params: TokenParams, id: number) {
      const controller = new AbortController()
      sends.set(id, controller)
      let secrets: string[] = []
      try {
        const { root } = await tokenOwner(params)
        await withRequestLock(root, () => ensureCollectionId(root))
        const { auth, values } = await tokenAuth(params)
        secrets = [
          ...requestSensitiveValues({ auth, headers: {} }),
          ...environmentSecretValues(values),
        ]
        const settings = await loadSettings(root)
        const { signal } = controller
        signal.throwIfAborted()
        await resolveOAuth2Token(
          auth,
          {
            collectionDir: root,
            mode: "interactive",
            signal,
            proxyPolicy: await proxyPolicyFor(
              root,
              settings,
              false,
              systemProxy,
              configDir,
            ),
            tlsPolicy: await tlsPolicyFor(root, settings, false),
          },
          { force: true },
        )
      } catch (error) {
        // Without its cause, because a provider can repeat a secret.
        throw new Error(redactKnownSecrets(errorMessage(error), secrets))
      } finally {
        sends.delete(id)
      }
    },

    /** The value of the token; only for a copy that the user asked for. */
    async revealToken(params: TokenParams): Promise<string> {
      const { root } = await tokenOwner(params)
      const token =
        (await hasCollectionId(root)) &&
        (await currentOAuth2Token((await tokenAuth(params)).auth, root))
      if (!token) throw new Error("There is no OAuth 2 token to copy")
      return token
    },

    async clearToken(params: TokenParams) {
      const { root } = await tokenOwner(params)
      await withRequestLock(root, () => ensureCollectionId(root))
      await clearOAuth2Token((await tokenAuth(params)).auth, root)
    },

    /** Opens the saved body in the default app of the system. */
    async openResponse(params: { dir: string; id: string }) {
      const { saved } = await bodyOf(params)
      if (!saved) throw new Error("Save the response first")
      await openResponseFile(saved)
    },

    /** The skill for agents, as `noodle agent install` installs it. */
    installSkill: () =>
      // Two at once would move each other's files away.
      (installing ??= installNoodleSkill().finally(
        () => (installing = undefined),
      )),

    /** The CLI of this app, as `noodle` for the terminal. */
    installCli: () => installCli(),

    /** Takes only a name, so that nothing in the window can open another address. */
    async openLink({ name }: { name: LinkName }) {
      if (!Object.hasOwn(LINKS, name)) throw new Error(`Unknown link: ${name}`)
      await openSystemBrowser(LINKS[name])
    },

    /** Whether the website already has the post about this version. */
    async hasNews() {
      const fetcher = createProxyFetcher(await appProxyPolicy(), (url, init) =>
        transport.fetch(String(url), init),
      )
      const response = await fetcher(newsUrl(pkg.version), {
        method: "HEAD",
        signal: AbortSignal.timeout(10_000),
      })
      await response.body?.cancel()
      return response.ok
    },
    openNews: () => openSystemBrowser(newsUrl(pkg.version)),

    /** Opens a collection, or without one the folder of the settings, in the external editor. */
    async openInEditor(params: {
      dir?: string
      /** A folder of the collection, one of its YAML files, or one of its scripts as "./name.js". */
      path?: string
    }) {
      const { dir, path } = params
      let folder = dir ? await requireCollectionRoot(dir) : configDir
      if (dir && path?.startsWith("./"))
        folder = await createScriptSourceResolver(folder)
          .resolveFile(path, { scope: "collection", path })
          .catch((error) => {
            throw new Error(`${path} is missing, or cannot be read`, {
              cause: error,
            })
          })
      else if (dir && path !== undefined) {
        const isFile = path.endsWith(".yml")
        if (isFile) yamlTarget(path)
        else validateId(path)
        const root = folder
        folder = join(root, path)
        if (!contains(await realpath(root), await realpath(folder)))
          throw new Error(`${path} is outside of the collection`)
        // An editor would create what it does not find.
        const found = await stat(folder)
        if (isFile ? !found.isFile() : !found.isDirectory())
          throw new Error(`${path} is not a ${isFile ? "file" : "folder"}`)
      }
      const { external_editor } = loadConfig(configDir)
      const editor = resolveExternalEditor(
        external_editor,
        detectExternalEditors(),
      )
      if (!editor) throw new Error("No supported external editor found")
      if (!dir) await mkdir(folder, { recursive: true })
      await launchExternalEditor(editor, folder)
    },

    async cancel({ id }: { id: number }) {
      sends.get(id)?.abort()
    },
  }

  return {
    methods,
    close() {
      scripts.dispose()
      for (const controller of sends.values()) controller.abort()
    },
  }
}

export type ServeMethods = ReturnType<typeof createServer>["methods"]

/** One JSON message per line: `{ id, method, params }` in, `{ id, result | error }` out. */
export async function runServe(): Promise<void> {
  // Ctrl+C in the terminal of the app also reaches this process. The app then
  // closes stdin, which stops it without cutting off a save.
  for (const signal of ["SIGINT", "SIGHUP"]) process.on(signal, () => {})
  // Stdout carries only protocol messages.
  console.log = console.error
  const write = (message: object) =>
    void process.stdout.write(`${JSON.stringify(message)}\n`)
  const server = createServer(write)
  const running = new Set<Promise<void>>()

  const handle = async (line: string) => {
    let id: number | null = null
    try {
      const message = JSON.parse(line)
      id = message.id
      if (!Object.hasOwn(server.methods, message.method))
        throw new Error(`Unknown method: ${message.method}`)
      const method = server.methods[message.method as keyof ServeMethods] as (
        params: unknown,
        id: unknown,
      ) => Promise<unknown>
      write({ id, result: (await method(message.params ?? {}, id)) ?? null })
    } catch (error) {
      write({
        id,
        error: {
          message: plainMessage(error),
          ...(error instanceof ServeError && { code: error.code }),
        },
      })
    }
  }

  const decoder = new TextDecoder()
  let pending = ""
  for await (const chunk of Bun.stdin.stream()) {
    const lines = decoder.decode(chunk, { stream: true }).split("\n")
    lines[0] = pending + lines[0]
    pending = lines.pop()!
    for (const line of lines) {
      if (!line.trim()) continue
      const task = handle(line).finally(() => running.delete(task))
      running.add(task)
    }
  }
  // The app is gone: stop its requests, but finish saving their history.
  server.close()
  await Promise.all(running)
  await flushTimelines()
  process.exit(0)
}
