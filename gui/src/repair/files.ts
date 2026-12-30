import { parentPath } from "../requests/tree"

export const SETTINGS_FILE = "settings.yml"
export const requestFile = (id: string) => `${id}.yml`
export const folderFile = (path: string) => `${path}/folder.yml`

/** What a file of the collection belongs to: a request, a folder, or the collection. */
export function ownerOf(file: string) {
  if (file === SETTINGS_FILE) return { kind: "settings" as const, id: "" }
  const id = file.replace(/\.yml$/, "")
  return id.endsWith("/folder")
    ? { kind: "folder" as const, id: parentPath(id) }
    : { kind: "request" as const, id }
}

/** The files that show as rows of a folder; a folder.yml is a mark on its folder. */
export const rowsIn = (files: string[], folder: string) =>
  files.filter(
    (file) => ownerOf(file).kind !== "folder" && parentPath(file) === folder,
  )
