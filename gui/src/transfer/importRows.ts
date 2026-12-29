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

/** The parameters of a path as a URL has them: `/pets/{id}` is `/pets/:id`. */
const withColons = (text: string) => text.replace(/\{([^}]+)\}/g, ":$1")

/** The tree of an import with each warning at its item; `rest` is about no single one. */
export function importRows(tree: TreeItem[], warnings: Warning[]) {
  const requests: { method: string; url: string; row: ImportRow }[] = []
  const rowOf = (item: TreeItem): ImportRow => {
    if (item.type === "folder")
      return { name: item.name, children: item.children.map(rowOf), notes: [] }
    const { name, method } = item
    const row = { name, method, notes: [] }
    requests.push({ method, url: withColons(item.url), row })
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
  /** The request of `GET /pets/{id}`, whose URL has a server before the path. */
  const findOperation = (name = "") => {
    const [method, path] = withColons(name).split(" ", 2)
    if (!path?.startsWith("/")) return
    // The shortest, because /admin/pets ends with /pets too.
    return requests
      .filter((it) => it.method === method && it.url.endsWith(path))
      .sort((a, b) => a.url.length - b.url.length)[0]?.row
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
    const row =
      paths.map(find).find((it) => it) ??
      (path.length === 1 ? findOperation(path[0]) : undefined)
    if (row) {
      row.notes.push(message)
      continue
    }
    // The name of the collection says nothing, but an operation does.
    const names = / \//.test(path[0] ?? "") ? path : path.slice(1)
    rest.push([names.join(" / "), message].filter(Boolean).join(": "))
  }
  return { rows, rest }
}
