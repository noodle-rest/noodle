import {
  existsSync,
  lstatSync,
  readFileSync,
  realpathSync,
  statSync,
} from "node:fs"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import {
  basename,
  dirname,
  isAbsolute,
  join,
  posix,
  relative,
  resolve,
  sep,
} from "node:path"
import { randomUUID } from "node:crypto"
import {
  getImporter,
  detectFormat,
  registerImporter,
  supportedFormats,
  type ImportCounts,
  type ImportResult,
  type ImportWarning,
  formatImportWarning,
  importWarningDocsUrl,
  isSkippedItem,
} from "../converters/index"
import {
  loadSettings,
  saveRequest,
  saveFolder,
  saveSettings,
} from "../filestore"
import { loadCollection } from "../filestore/load"
import {
  AUTH_INHERITANCE_VERSION,
  authInheritanceChanges,
  ensureAuthInheritance,
} from "../filestore/migrate"
import { publishImportFiles } from "./importFiles"
import { formatJson } from "../lang/formatJson"
import type {
  Auth,
  Collection,
  CollectionItem,
  Environment,
  Folder,
  Request,
} from "../schema"
import { validateEnvironment } from "../env/save"
import { getNoodleConfigDir, validateFilenameSegment } from "../userPath"
import { loadConfig } from "../config"
import {
  downloadImportSource,
  importUrlSecrets,
  isImportUrl,
} from "../importSource"
import {
  resolveProxyPolicy,
  takeSystemProxyFromEnv,
  type ProxyPolicy,
} from "../proxy"
import { loadAppProxyCredentials } from "../secrets"
import { redactKnownSecrets } from "../secrets/redact"
import { ensureCollectionGitignore } from "../filestore/bootstrap"
import { validateId, validateRequestBasename } from "../requestId"

// Existing collections keep their own auth, so the imported collection auth
// (or none) moves to the top-level items that would otherwise inherit it.
function withCollectionAuth(
  items: CollectionItem[],
  auth: Auth,
): CollectionItem[] {
  return items.map((item) => {
    if (item.type === "folder") {
      const current = item.data.overrides?.auth
      if (current && current.type !== "inherit") return item
      return {
        ...item,
        data: { ...item.data, overrides: { ...item.data.overrides, auth } },
      }
    }
    const current = item.data.auth
    if (current && current.type !== "inherit") return item
    return { ...item, data: { ...item.data, auth } }
  })
}

function serializeEnv(env: Environment): string {
  let out = ""
  if (env.color) out += `_color=${env.color}\n`
  for (const [key, value] of Object.entries(env.vars)) {
    out += `${key}=${value}\n`
  }
  if (env.disabledVars) {
    for (const [key, value] of Object.entries(env.disabledVars)) {
      out += `# ${key}=${value}\n`
    }
  }
  return out
}

async function writeCollection(
  dir: string,
  collection: Collection,
  overwrite = true,
): Promise<void> {
  for (const item of collection.items) {
    if (item.type === "request") {
      await saveRequest(dir, item.data, { overwrite })
    } else if (item.type === "folder") {
      const folder = item.data
      await saveFolder(dir, folder)
      await writeCollection(
        dir,
        {
          id: folder.id,
          name: folder.name,
          items: folder.children,
        },
        overwrite,
      )
    }
  }
}

function formatRequest(request: Request): {
  request: Request
  formatted: boolean
} {
  if ((request.bodyType ?? "json") !== "json" || request.body === undefined) {
    return { request, formatted: false }
  }
  const body = formatJson(request.body)
  return {
    request: body === request.body ? request : { ...request, body },
    formatted: body !== request.body,
  }
}

function formatItems(items: CollectionItem[]): {
  items: CollectionItem[]
  formattedJsonBodies: number
} {
  let formattedJsonBodies = 0
  const formattedItems = items.map((item): CollectionItem => {
    if (item.type === "request") {
      const formatted = formatRequest(item.data)
      if (formatted.formatted) formattedJsonBodies++
      return { type: "request", data: formatted.request }
    }
    const children = formatItems(item.data.children)
    formattedJsonBodies += children.formattedJsonBodies
    return {
      type: "folder",
      data: { ...item.data, children: children.items },
    }
  })
  return { items: formattedItems, formattedJsonBodies }
}

function hasScriptedItems(items: CollectionItem[]): boolean {
  return items.some((item) =>
    Boolean(
      item.data.scripts ||
      item.data.tests ||
      (item.type === "folder" && hasScriptedItems(item.data.children)),
    ),
  )
}

function importPaths(
  items: CollectionItem[],
  environments: Environment[],
): string[] {
  const paths: string[] = []
  const visit = (children: CollectionItem[]) => {
    for (const item of children) {
      if (item.type === "request") {
        validateId(item.data.id)
        validateRequestBasename(item.data.id)
        paths.push(`${item.data.id}.yml`)
      } else {
        validateId(item.data.path)
        paths.push(posix.join(item.data.path, "folder.yml"))
        visit(item.data.children)
      }
    }
  }
  visit(items)
  for (const environment of environments) {
    paths.push(posix.join(".environments", `${environment.name}.env`))
  }
  return paths
}

function validateImportedEnvironments(environments: Environment[]): void {
  for (const environment of environments) {
    try {
      validateEnvironment(environment)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      throw new Error(
        `invalid imported environment "${environment.name}": ${message}`,
        { cause: error },
      )
    }
  }
}

function canonicalDestination(path: string): string {
  try {
    return realpathSync(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error
    try {
      lstatSync(path)
    } catch (missing) {
      if ((missing as NodeJS.ErrnoException).code !== "ENOENT") throw missing
      const parent = dirname(path)
      if (parent !== path)
        return join(canonicalDestination(parent), basename(path))
    }
    throw error
  }
}

function validateImportPath(root: string, path: string): void {
  const target = resolve(root, path)
  const rel = relative(resolve(root), target)
  if (
    !path ||
    path.includes("\\") ||
    rel === ".." ||
    rel.startsWith(`..${sep}`) ||
    isAbsolute(rel)
  ) {
    throw new Error(`invalid imported path "${path}"`)
  }
  for (const segment of path.split("/")) validateFilenameSegment(segment)
  let canonicalRelative: string
  try {
    canonicalRelative = relative(
      canonicalDestination(resolve(root)),
      canonicalDestination(target),
    )
  } catch (error) {
    throw new Error(`invalid imported path "${path}"`, { cause: error })
  }
  if (
    canonicalRelative === ".." ||
    canonicalRelative.startsWith(`..${sep}`) ||
    isAbsolute(canonicalRelative)
  )
    throw new Error(`invalid imported path "${path}"`)
}

function findConflicts(
  root: string,
  paths: string[],
  checkExisting: boolean,
): string[] {
  const conflicts = new Set<string>()
  const planned = new Set<string>()
  for (const path of paths) {
    let blocked = false
    let parent = dirname(path)
    while (parent !== ".") {
      const parentPath = join(root, parent)
      if (existsSync(parentPath) && !statSync(parentPath).isDirectory()) {
        conflicts.add(parent)
        blocked = true
      }
      parent = dirname(parent)
    }
    if (blocked) continue
    validateImportPath(root, path)
    if (planned.has(path)) conflicts.add(path)
    planned.add(path)
    const target = lstatSync(join(root, path), { throwIfNoEntry: false })
    if (target && (checkExisting || !target.isFile())) conflicts.add(path)
  }
  return [...conflicts].sort()
}

/**
 * Existing folders without a folder.yml, with requests that would inherit the
 * auth or headers of the imported one. An existing folder.yml is a file in the way.
 */
async function findChangedFolders(
  root: string,
  items: CollectionItem[],
  planned: Set<string>,
): Promise<string[]> {
  // Links, and names in another case, can be the same folder.
  const identity = (path: string) => {
    const info = statSync(join(root, path), {
      throwIfNoEntry: false,
      bigint: true,
    })
    return info?.isDirectory() ? `${info.dev}:${info.ino}` : undefined
  }
  const foldersOf = (items: CollectionItem[]): Folder[] =>
    items.flatMap((item) =>
      item.type === "folder"
        ? [item.data, ...foldersOf(item.data.children)]
        : [],
    )
  const imported = new Map<string, Folder>()
  for (const folder of foldersOf(items)) {
    const id = identity(folder.path)
    if (id && !existsSync(join(root, folder.path, "folder.yml")))
      imported.set(id, folder)
  }
  if (!imported.size) return []
  const existing = await loadCollection(root, {
    tolerant: true,
    loadScripts: false,
  })
  const settings = await loadSettings(root)
  // The import first upgrades an older collection, which takes "none" out of its folders.
  const older = (settings.schemaVersion ?? 1) < AUTH_INHERITANCE_VERSION
  const inherits = (auth?: Auth) => !auth || auth.type === "inherit"
  const passesAuth = ({ path, overrides }: Folder) =>
    inherits(imported.get(identity(path) ?? "")?.overrides?.auth) &&
    (inherits(overrides?.auth) || (older && overrides?.auth?.type === "none"))
  const changes = (
    children: CollectionItem[],
    auth: boolean,
    headers: boolean,
  ): boolean =>
    children.some((item) =>
      item.type === "folder"
        ? changes(item.data.children, auth && passesAuth(item.data), headers)
        : !planned.has(`${item.data.id}.yml`) &&
          (headers || (auth && inherits(item.data.auth))),
    )
  return foldersOf(existing.items)
    .flatMap((folder) => {
      const from = imported.get(identity(folder.path) ?? "")
      if (!from) return []
      const { auth, headers = {} } = from.overrides ?? {}
      // Without auth in the collection, "none" changes nothing for them.
      const newAuth =
        !inherits(auth) &&
        (auth!.type !== "none" || (settings.auth?.type ?? "none") !== "none")
      return changes(folder.children, newAuth, !!Object.keys(headers).length)
        ? [from.path]
        : []
    })
    .sort()
}

function validateCollectionId(id: string): void {
  if (
    !id ||
    id === "." ||
    id.includes("..") ||
    id.includes("/") ||
    id.includes("\\")
  ) {
    throw new Error(`invalid imported collection id "${id}"`)
  }
  validateFilenameSegment(id)
}

export type ImportDestination =
  | { kind: "current"; collectionDir: string }
  | { kind: "new"; parentDir: string }

export interface ImportOptions {
  source: string
  format?: string
  outputDir?: string
  silent?: boolean
  destination?: ImportDestination
  // URL sources only. The policy defaults to the global proxy settings.
  proxyPolicy?: ProxyPolicy
  signal?: AbortSignal
  // The last moment at which aborting the signal still has an effect.
  onDownloaded?: () => void
  // From loadImportSource, so that another plan for it reads nothing again.
  loaded?: LoadedSource
}

export interface LoadedSource {
  content: string
  documentUrl?: string
}

let _importersRegistered = false

async function globalProxyPolicy(): Promise<ProxyPolicy> {
  const appProxy = loadConfig(getNoodleConfigDir()).proxy
  return resolveProxyPolicy({
    appProxy,
    appCredentials: await loadAppProxyCredentials(appProxy),
    systemProxy: takeSystemProxyFromEnv(),
  })
}

export async function loadImportSource(
  options: ImportOptions,
): Promise<LoadedSource> {
  const { source } = options
  if (isImportUrl(source)) {
    const downloaded = await downloadImportSource(
      source,
      options.proxyPolicy ?? (await globalProxyPolicy()),
      options.signal,
    )
    options.onDownloaded?.()
    return downloaded
  }
  try {
    return { content: readFileSync(source, "utf-8") }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    throw new Error(`cannot read source file "${source}": ${msg}`, { cause: e })
  }
}

export interface ImportSummary {
  path: string
  name: string
  format: string
  counts: ImportCounts
  formattedJsonBodies: number
  warnings?: ImportWarning[]
}

export interface ImportPlan {
  summary: ImportSummary
  // Files the import writes, relative to summary.path.
  paths: string[]
  // The imported files that already exist; the CLI replaces them.
  replaces: string[]
  // Existing files that keep their content but get new settings or auth.
  updates: string[]
  conflicts: string[]
  // Why the import cannot be written, or undefined when it can.
  error?: string
  result: ImportResult
  destination: ImportDestination | { kind: "output" }
  intoExisting: boolean
}

function summarize(
  result: ImportResult,
  base: Pick<ImportSummary, "path" | "format" | "formattedJsonBodies">,
): ImportSummary {
  const warnings = (result.warnings ?? []).map((warning) => ({
    ...warning,
    docsUrl: importWarningDocsUrl(warning),
  }))
  let requests = 0
  let folders = 0
  const visit = (items: CollectionItem[]) => {
    for (const item of items) {
      if (item.type === "request") requests++
      else {
        folders++
        visit(item.data.children)
      }
    }
  }
  visit(result.collection.items)
  return {
    path: base.path,
    name: result.collection.name,
    format: base.format,
    counts: {
      requests,
      folders,
      environments: result.environments.length,
      warnings: warnings.length,
      skipped: warnings.filter(isSkippedItem).length,
    },
    formattedJsonBodies: base.formattedJsonBodies,
    ...(warnings.length ? { warnings } : {}),
  }
}

// Read-only, so a preview and the write that follows it run the same checks.
async function checkTarget(
  destination: ImportPlan["destination"],
  collDir: string,
  result: ImportResult,
): Promise<Pick<ImportPlan, "conflicts" | "error">> {
  const entry = () => lstatSync(collDir, { throwIfNoEntry: false })
  if (destination.kind === "current") {
    if (!existsSync(collDir) || !statSync(collDir).isDirectory())
      throw new Error(`import target is not a directory: ${collDir}`)
  } else if (destination.kind === "new") {
    const { parentDir } = destination
    if (!existsSync(parentDir) || !statSync(parentDir).isDirectory())
      throw new Error(`import parent is not a directory: ${parentDir}`)
  } else {
    let parent = dirname(resolve(collDir))
    // A missing Windows drive is its own parent.
    while (!existsSync(parent) && dirname(parent) !== parent)
      parent = dirname(parent)
    if (!existsSync(parent) || !statSync(parent).isDirectory())
      throw new Error(`import output is not a directory: ${parent}`)
    if (entry()?.isDirectory() === false)
      return { conflicts: [], error: "Import target is not a directory" }
  }
  const exists = entry() !== undefined
  if (
    exists &&
    (result.collection.scripts ||
      result.collection.tests ||
      hasScriptedItems(result.collection.items))
  )
    return {
      conflicts: [],
      error: "Collection scripts require importing into a new collection",
    }
  if (destination.kind === "new" && exists)
    return { conflicts: [], error: `import target already exists: ${collDir}` }
  const { items } = result.collection
  const paths = importPaths(items, result.environments)
  const conflicts = findConflicts(
    collDir,
    paths,
    destination.kind === "current",
  )
  if (conflicts.length)
    return { conflicts, error: `import conflicts:\n${conflicts.join("\n")}` }
  if (!exists) return { conflicts }
  let folders: string[]
  try {
    folders = await findChangedFolders(collDir, items, new Set(paths))
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : String(cause)
    return { conflicts, error }
  }
  if (!folders.length) return { conflicts }
  return {
    conflicts: folders.map((path) => posix.join(path, "folder.yml")),
    error: `This would change the auth or headers of requests already in:\n${folders.join("\n")}\nImport into a new collection instead.`,
  }
}

// Loads and converts the source and checks the target. Writes nothing.
export async function planImport(options: ImportOptions): Promise<ImportPlan> {
  if (!_importersRegistered) {
    const { openApiImporter } = await import("../converters/openapi/index")
    const { swaggerImporter } = await import("../converters/swagger/index")
    const { postmanImporter } = await import("../converters/postman/index")
    const { insomniaImporter } = await import("../converters/insomnia/index")
    registerImporter(openApiImporter)
    registerImporter(swaggerImporter)
    registerImporter(postmanImporter)
    registerImporter(insomniaImporter)
    _importersRegistered = true
  }
  const { format, outputDir = "./collections" } = options
  const { content, documentUrl } =
    options.loaded ?? (await loadImportSource(options))

  let importerType = format
  if (!importerType) {
    const detected = detectFormat(content)
    if (!detected) {
      throw new Error(
        `cannot detect format of "${documentUrl ?? options.source}". Supported: ${supportedFormats().join(", ")}`,
      )
    }
    importerType = detected
  }

  const importer = getImporter(importerType)
  if (!importer) {
    throw new Error(
      `unknown import format "${importerType}". Supported: ${supportedFormats().join(", ")}`,
    )
  }

  let result: ImportResult
  try {
    result = await importer.import(content, documentUrl)
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    // Import errors quote the document, and a download can repeat its own URL.
    if (documentUrl)
      throw new Error(
        redactKnownSecrets(
          msg.split("\n", 1)[0]!,
          importUrlSecrets(options.source),
        ),
      )
    throw new Error(msg, { cause: e })
  }

  if (result.collection.items.length === 0) {
    const skipped = (result.warnings ?? []).filter(isSkippedItem)
    throw new Error(
      skipped.length
        ? `nothing to import — every item was skipped:\n${skipped.map(formatImportWarning).join("\n")}`
        : "nothing to import — spec contains no operations",
    )
  }

  const formatted = formatItems(result.collection.items)
  validateCollectionId(result.collection.id)
  validateImportedEnvironments(result.environments)
  result = {
    ...result,
    collection: { ...result.collection, items: formatted.items },
  }

  const destination = options.destination ?? { kind: "output" }
  const collDir =
    destination.kind === "current"
      ? destination.collectionDir
      : join(
          destination.kind === "new" ? destination.parentDir : outputDir,
          result.collection.id,
        )
  const intoExisting = destination.kind === "current" || existsSync(collDir)
  // Never let imported items inherit the destination's credentials.
  if (intoExisting) {
    const { auth, ...collection } = result.collection
    result = {
      ...result,
      collection: {
        ...collection,
        items: withCollectionAuth(collection.items, auth ?? { type: "none" }),
      },
    }
  }

  const target = await checkTarget(destination, collDir, result)
  const { conflicts } = target
  let { error } = target
  const importedPaths = importPaths(
    result.collection.items,
    result.environments,
  )
  let replaces: string[] = []
  let updates: string[] = []
  let changed: string[] = []
  if (!error && intoExisting) {
    try {
      changed = await authInheritanceChanges(collDir)
      const exists = (path: string) => existsSync(join(collDir, path))
      replaces = importedPaths.filter(exists)
      updates = [
        ...new Set([
          ...(destination.kind === "output" ? ["settings.yml"] : []),
          ...changed,
        ]),
      ].filter((path) => exists(path) && !replaces.includes(path))
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause)
    }
  }
  return {
    summary: summarize(result, {
      path: collDir,
      format: importerType,
      formattedJsonBodies: formatted.formattedJsonBodies,
    }),
    paths: [
      ...new Set([
        ...(intoExisting ? [] : [".gitignore"]),
        ...(destination.kind === "current" ? [] : ["settings.yml"]),
        // An upgrade creates a missing settings.yml.
        ...changed,
        ...importedPaths,
      ]),
    ],
    replaces,
    updates,
    conflicts,
    ...(error ? { error } : {}),
    result,
    destination,
    intoExisting,
  }
}

export async function writeImport(plan: ImportPlan): Promise<ImportSummary> {
  const { destination, intoExisting } = plan
  const collDir = plan.summary.path
  let { result } = plan
  // The target may have changed while the user read the preview.
  const { error } = await checkTarget(destination, collDir, result)
  if (error) throw new Error(error)
  if (intoExisting !== existsSync(collDir))
    throw new Error("the import target changed after the preview; try again")

  const overwrite = destination.kind !== "current"
  const plannedPaths = importPaths(result.collection.items, result.environments)
  let removePartialImport = false
  let stage: string | undefined
  let publishing = false
  try {
    if (!intoExisting) {
      if (destination.kind === "output")
        await mkdir(dirname(collDir), { recursive: true })
      await mkdir(collDir)
      removePartialImport = true
      await ensureCollectionGitignore(collDir)
    }

    if (intoExisting) {
      // Upgrade older collections before adding items that use new auth
      // rules; a later upgrade would turn their inherited auth into none.
      await ensureAuthInheritance(collDir)
      stage = await mkdtemp(join(collDir, ".noodle-import-"))
    }
    const output = stage ?? collDir
    try {
      await writeCollection(output, result.collection, overwrite)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      throw new Error(`failed to write collection: ${msg}`, { cause: e })
    }

    if (result.environments.length > 0) {
      const envDir = join(output, ".environments")
      await mkdir(envDir, { recursive: true })
      for (const env of result.environments) {
        await writeFile(
          join(envDir, `${env.name}.env`),
          serializeEnv(env),
          overwrite ? "utf8" : { encoding: "utf8", flag: "wx" },
        )
      }
    }

    const finish = async () => {
      if (destination.kind === "current") return
      validateImportPath(collDir, "settings.yml")
      const settings = await loadSettings(collDir)
      await saveSettings(collDir, {
        ...settings,
        collectionId: settings.collectionId ?? randomUUID(),
        ...(!intoExisting
          ? {
              schemaVersion: AUTH_INHERITANCE_VERSION,
              ...(result.description
                ? { description: result.description }
                : {}),
            }
          : {}),
        ...(result.collection.auth ? { auth: result.collection.auth } : {}),
        ...(result.collection.scripts
          ? { scripts: result.collection.scripts }
          : {}),
      })
    }
    if (stage) {
      publishing = true
      const cleanupWarning = await publishImportFiles(
        stage,
        resolve(collDir),
        plannedPaths,
        overwrite,
        finish,
      )
      if (cleanupWarning)
        result = {
          ...result,
          warnings: [...(result.warnings ?? []), cleanupWarning],
        }
    } else await finish()
  } catch (e) {
    if (stage && !publishing) await rm(stage, { recursive: true, force: true })
    if (removePartialImport) {
      try {
        await rm(collDir, { recursive: true, force: true })
      } catch (cleanupError) {
        const message = e instanceof Error ? e.message : String(e)
        const cleanupMessage =
          cleanupError instanceof Error
            ? cleanupError.message
            : String(cleanupError)
        throw new Error(
          `${message}; failed to clean up partial import: ${cleanupMessage}`,
          { cause: cleanupError },
        )
      }
    }
    throw e
  }

  return summarize(result, plan.summary)
}

export async function runImport(
  options: ImportOptions,
): Promise<ImportSummary> {
  const summary = await writeImport(await planImport(options))
  if (!options.silent)
    process.stdout.write(
      `Imported ${summary.name} → ${summary.path}\n${(summary.warnings ?? []).map((warning) => `Warning: ${formatImportWarning(warning)}\n`).join("")}`,
    )
  return summary
}
