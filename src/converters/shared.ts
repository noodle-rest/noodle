import * as yaml from "../yaml"
import type { Method } from "../schema"
import type { UnsupportedImportWarning } from "./index"
import { normalizeDescription } from "../lang/description"

export const FIELD_DESCRIPTIONS_MESSAGE =
  "Descriptions of parameters, headers, or body fields were not imported."

// Copied as written: variables in a description are never converted.
export function descriptionFields(value: unknown): { description?: string } {
  const description =
    typeof value === "string" ? normalizeDescription(value) : undefined
  return description ? { description } : {}
}

export function hasDescription(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    "description" in value &&
    !!descriptionFields(value.description).description
  )
}

export type FieldWarn = (
  code: UnsupportedImportWarning["code"],
  field: string,
  message: string,
) => void

export function fieldWarner(
  format: UnsupportedImportWarning["format"],
  itemPath: string[],
  warnings: { push(warning: UnsupportedImportWarning): unknown },
): FieldWarn {
  return (code, field, message) =>
    warnings.push({ code, format, itemPath, field, message })
}

// No prototype: methods come from the source, such as "constructor".
export const METHOD_UPPER: Record<string, Method> = Object.assign(
  Object.create(null),
  {
    get: "GET",
    post: "POST",
    put: "PUT",
    patch: "PATCH",
    delete: "DELETE",
    head: "HEAD",
    options: "OPTIONS",
  },
)

export function slugify(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
}

export function setOwn<T>(record: Record<string, T>, key: string, value: T) {
  Object.defineProperty(record, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  })
}

export function parseJsonOrYaml(content: string): unknown {
  try {
    return JSON.parse(content)
  } catch {
    return yaml.load(content)
  }
}
