import type { Collection, Environment } from "../schema"

export interface ScriptImportWarning {
  code: "foreign-script-not-converted"
  format: "postman" | "insomnia"
  itemPath: string[]
  phase: string
  message: string
  unsupportedGlobals?: string[]
  reason?:
    | "syntax"
    | "unsupported-globals"
    | "unverifiable"
    | "unsupported-placement"
}

export interface OpenApiImportWarning {
  code: "openapi-field-not-converted"
  format: "openapi" | "swagger"
  itemPath: string[]
  field: string
  message: string
}

export interface ImportCleanupWarning {
  code: "import-cleanup-failed"
  format: "import"
  itemPath: string[]
  field: "cleanup"
  message: string
}

// A source field Noodle cannot represent. Messages never quote source values.
export interface UnsupportedImportWarning {
  code:
    | "unsupported-method"
    | "unsupported-item"
    | "unsupported-auth"
    | "unsupported-body"
    | "unsupported-header"
    | "unsupported-variable"
    | "unsupported-setting"
    | "unsupported-example"
    | "unsupported-description"
  format: "postman" | "insomnia"
  itemPath: string[]
  field: string
  message: string
}

export type ImportWarning = (
  | ScriptImportWarning
  | OpenApiImportWarning
  | ImportCleanupWarning
  | UnsupportedImportWarning
) & { docsUrl?: string }

const DOCS_PAGES: Record<ImportWarning["format"], string> = {
  openapi: "openapi",
  swagger: "openapi",
  postman: "postman",
  insomnia: "insomnia",
  import: "import",
}

// Heading anchors of the migration pages in noodle-site.
const DOCS_SECTIONS: Record<ImportWarning["code"], string> = {
  "openapi-field-not-converted": "what-is-not-imported",
  "foreign-script-not-converted": "scripts",
  "import-cleanup-failed": "cleanup-warnings",
  "unsupported-method": "methods",
  "unsupported-item": "skipped-items",
  "unsupported-auth": "authentication",
  "unsupported-body": "bodies",
  "unsupported-header": "headers",
  "unsupported-variable": "variables",
  "unsupported-setting": "settings",
  "unsupported-example": "saved-examples",
  "unsupported-description": "what-is-not-imported",
}

export function importWarningDocsUrl(
  warning: Pick<ImportWarning, "code" | "format">,
): string {
  return `https://noodlerest.dev/docs/import/${DOCS_PAGES[warning.format]}/#${DOCS_SECTIONS[warning.code]}`
}

export interface ImportCounts {
  requests: number
  folders: number
  environments: number
  warnings: number
  skipped: number
}

// Whether the warning stands for one source item that was not created.
export function isSkippedItem(warning: ImportWarning): boolean {
  return (
    warning.code === "unsupported-method" ||
    warning.code === "unsupported-item" ||
    (warning.code === "openapi-field-not-converted" &&
      (warning.field === "method" || warning.field === "path"))
  )
}

export function formatImportCounts(counts: ImportCounts): string {
  const count = (value: number, noun: string) =>
    `${value} ${noun}${value === 1 ? "" : "s"}`
  return [
    count(counts.requests, "request"),
    count(counts.folders, "folder"),
    count(counts.environments, "environment"),
    ...(counts.warnings ? [count(counts.warnings, "warning")] : []),
    ...(counts.skipped ? [count(counts.skipped, "skipped item")] : []),
  ].join(", ")
}

export function formatImportWarning(warning: ImportWarning): string {
  const field = "phase" in warning ? warning.phase : warning.field
  return `${JSON.stringify(warning.itemPath.join(" / "))} (${JSON.stringify(field)}): ${warning.message}`
}

export function importWarningHelp(warnings: ImportWarning[]): string[] {
  return [...new Set(warnings.map(importWarningDocsUrl))].map(
    (url) => `Help: ${url}`,
  )
}

export interface ImportResult<W extends ImportWarning = ImportWarning> {
  collection: Collection
  // Saved to settings.yml when the import creates the collection.
  description?: string
  environments: Environment[]
  warnings?: W[]
}

export interface Importer {
  type: string
  detect(content: string): boolean
  // documentUrl: where the content was downloaded from; absent for local files.
  import(
    content: string,
    documentUrl?: string,
  ): ImportResult | Promise<ImportResult>
}

const _registry: Importer[] = []

export function registerImporter(importer: Importer): void {
  const idx = _registry.findIndex((i) => i.type === importer.type)
  if (idx !== -1) {
    _registry[idx] = importer
    return
  }
  _registry.push(importer)
}

export function detectFormat(content: string): string | null {
  for (const importer of _registry) {
    if (importer.detect(content)) return importer.type
  }
  return null
}

export function getImporter(type: string): Importer | undefined {
  return _registry.find((i) => i.type === type)
}

export function supportedFormats(): string[] {
  return _registry.map((i) => i.type)
}

export function clearRegistry(): void {
  _registry.length = 0
}
