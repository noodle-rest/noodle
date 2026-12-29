import { lang } from "./lang"
import type { Auth, Folder, KvEntry, ScriptFields } from "./schema"

/** What folder.yml says, without the requests inside. The desktop app edits it. */
export interface FolderFields extends ScriptFields {
  path: string
  name: string
  seq?: number
  description?: string
  tags?: string[]
  headers: Record<string, KvEntry>
  auth: Auth
}

const lastPart = (path: string) => path.slice(path.lastIndexOf("/") + 1)

export function parseFolderFields(path: string, text: string): FolderFields {
  // An empty file is valid, but no mapping.
  const { meta, overrides, ...fields } = text ? lang.parseFolder(text) : {}
  return {
    path,
    name: meta?.name ?? lastPart(path),
    seq: meta?.seq,
    ...fields,
    headers: overrides?.headers ?? {},
    auth: overrides?.auth ?? { type: "inherit" },
  }
}

export const folderOf = ({
  headers,
  auth,
  name,
  ...fields
}: FolderFields): Folder => ({
  ...fields,
  id: lastPart(fields.path),
  name: name.trim(),
  overrides: { headers, auth },
  children: [],
})
