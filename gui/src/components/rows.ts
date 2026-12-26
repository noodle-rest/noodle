import type { EnvironmentRow } from "../../../src/app/serve"
import type { FormEntry, KvEntry, ParamEntry } from "../../../src/schema"

export type Row = ParamEntry & {
  type?: FormEntry["type"] | EnvironmentRow["type"]
} & Pick<EnvironmentRow, "origin" | "status">

export const headersToRows = (headers: Record<string, KvEntry>): Row[] =>
  Object.entries(headers).map(([name, entry]) => ({ name, ...entry }))

export const rowsToHeaders = (rows: Row[]): Record<string, KvEntry> =>
  Object.fromEntries(
    rows.map(({ name, value, enabled }) => [name, { value, enabled }]),
  )

export function duplicateNames(rows: Row[]): Set<string> {
  const seen = new Set<string>()
  return new Set(
    rows.flatMap(({ name }) => {
      if (!name) return []
      if (seen.has(name)) return [name]
      seen.add(name)
      return []
    }),
  )
}
