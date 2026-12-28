import type { ImportPreview, TreeItem } from "../backend/noodle"

type Warning = ImportPreview["warnings"][number]

/** A folder or request of an import, or one that is left out, with what is lost. */
export interface ImportRow {
  name: string
  method?: string
  children?: ImportRow[]
  notes: string[]
  skipped?: boolean
}

/** `$base_url/pets/:id` and `/pets/{id}` are the same address. */
const addressOf = (method: string, url: string) =>
  `${method} ${url.replace(/^\$\w+/, "").replace(/\{([^}]+)\}/g, ":$1")}`

/** The tree of an import with each warning at its item; `rest` is about no single one. */
export function importRows(tree: TreeItem[], warnings: Warning[]) {
  const byAddress = new Map<string, ImportRow>()
  const rowOf = (item: TreeItem): ImportRow => {
    if (item.type === "folder")
      return { name: item.name, children: item.children.map(rowOf), notes: [] }
    const { name, method } = item
    const row = { name, method, notes: [] }
    byAddress.set(addressOf(method, item.url), row)
    return row
  }
  const rows = tree.map(rowOf)
  const find = (names: string[]) => {
    let row: ImportRow | undefined
    let inside: ImportRow[] | undefined = rows
    for (const name of names) {
      row = inside?.find((it) => it.name === name && !it.skipped)
      if (!row) return
      inside = row.children
    }
    return row
  }
  const rest: string[] = []
  for (const { path, message, skipped } of warnings) {
    // Postman and Insomnia start with the name of the collection.
    const paths = [path.slice(1), path]
    if (skipped && path.length) {
      const parent = paths
        .map((names) => find(names.slice(0, -1)))
        .find((row) => row?.children)
      const name = path.at(-1)!
      const list = parent?.children ?? rows
      const row = list.find((it) => it.skipped && it.name === name)
      if (row) row.notes.push(message)
      else list.push({ name, notes: [message], skipped: true })
      continue
    }
    const [method = "", url] = path[0]?.split(" ", 2) ?? []
    const row =
      paths.map(find).find((it) => it) ??
      (path.length === 1 && url
        ? byAddress.get(addressOf(method, url))
        : undefined)
    if (row) row.notes.push(message)
    else
      rest.push(
        path.length > 1 ? `${path.slice(1).join(" / ")}: ${message}` : message,
      )
  }
  return { rows, rest }
}
