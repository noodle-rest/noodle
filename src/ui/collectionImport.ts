import { realpathSync } from "node:fs"
import { isAbsolute, relative, resolve, sep } from "node:path"
import type { ImportOptions, ImportPlan } from "../app/import"
import type { ProxyPolicy } from "../proxy"
import { expandUserPath } from "../userPath"
import { truncateToWidth } from "./format"
import {
  formatImportCounts,
  formatImportWarning,
  importWarningHelp,
  type ImportCounts,
  type ImportWarning,
} from "../converters"

export type CollectionImportDestination = "new" | "current"

export interface CollectionImportValues {
  source: string
  destination: CollectionImportDestination
  parentDir: string
}

type ImportPlanner = (options: ImportOptions) => Promise<ImportPlan>

export function formatCollectionImportMessage(
  warnings: ImportWarning[] | undefined,
  counts?: ImportCounts,
): string {
  const title = counts
    ? `Imported ${formatImportCounts(counts)}`
    : "Collection imported"
  if (!warnings?.length) return title
  const summary = counts ? [title] : []
  if (
    !warnings.every(
      (warning) => warning.code === "foreign-script-not-converted",
    )
  )
    return [
      ...summary,
      `Imported with ${warnings.length} warning(s).`,
      ...warnings.map(formatImportWarning),
      ...importWarningHelp(warnings),
    ].join("\n")
  const label = (value: string, width: number) =>
    truncateToWidth(JSON.stringify(value).slice(1, -1), width)
  return [
    ...summary,
    `Imported with ${warnings.length} unconverted script(s).`,
    ...warnings.slice(0, 3).map((warning) => {
      const { itemPath, phase, unsupportedGlobals, reason } = warning
      const header = `${label(itemPath.join(" / "), 40)} (${label(phase, 20)})`
      if (unsupportedGlobals?.length)
        return `${header}\n  Unsupported: ${label(unsupportedGlobals.join(", "), 46)}`
      if (reason) return `${header}\n  ${label(reason, 60)}`
      return header
    }),
    ...(warnings.length > 3 ? [`and ${warnings.length - 3} more`] : []),
    "Unconverted scripts were omitted. Review before sending.",
    ...importWarningHelp(warnings),
  ].join("\n")
}

function canonicalPath(path: string): string {
  try {
    return realpathSync(path)
  } catch {
    return resolve(path)
  }
}

function isInsideCollection(collectionDir: string, parentDir: string): boolean {
  const rel = relative(canonicalPath(collectionDir), canonicalPath(parentDir))
  return (
    rel === "" ||
    (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel))
  )
}

export async function planCollectionImport({
  values,
  collectionDir,
  hasUnsavedChanges,
  pending,
  planImport,
  ...download
}: {
  values: CollectionImportValues
  /** The open one, if there is one. */
  collectionDir?: string
  hasUnsavedChanges: boolean
  pending: { current: boolean }
  planImport?: ImportPlanner
  proxyPolicy?: ProxyPolicy
  signal?: AbortSignal
  onDownloaded?: () => void
  loaded?: ImportOptions["loaded"]
}): Promise<ImportPlan | null> {
  if (values.destination === "current" && hasUnsavedChanges) {
    throw new Error("Save all changes before importing into this collection")
  }
  const parentDir = expandUserPath(values.parentDir)
  if (
    values.destination === "new" &&
    collectionDir !== undefined &&
    isInsideCollection(collectionDir, parentDir)
  ) {
    throw new Error("Choose a parent folder outside the current collection")
  }
  if (pending.current) return null

  pending.current = true
  try {
    const plan = planImport ?? (await import("../app/import")).planImport
    return await plan({
      source: expandUserPath(values.source),
      destination:
        values.destination === "current"
          ? { kind: "current", collectionDir: collectionDir! }
          : { kind: "new", parentDir },
      ...download,
    })
  } finally {
    pending.current = false
  }
}
