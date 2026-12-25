import type { TreeItem } from "./noodle"

type RequestItem = Extract<TreeItem, { type: "request" }>

export function filterTree(items: TreeItem[], query: string): TreeItem[] {
  const text = query.trim().toLowerCase()
  if (!text) return items
  return items.flatMap((item): TreeItem[] => {
    if (item.type === "request")
      return `${item.name}\n${item.id}\n${item.url}`
        .toLowerCase()
        .includes(text)
        ? [item]
        : []
    const children = filterTree(item.children, text)
    return children.length ? [{ ...item, children }] : []
  })
}

export function allRequests(items: TreeItem[]): RequestItem[] {
  return items.flatMap((item) =>
    item.type === "request" ? [item] : allRequests(item.children),
  )
}

export function folderPaths(items: TreeItem[]): string[] {
  return items.flatMap((item) =>
    item.type === "folder" ? [item.path, ...folderPaths(item.children)] : [],
  )
}

export const parentPath = (id: string) =>
  id.slice(0, Math.max(0, id.lastIndexOf("/")))

/** "a/b/c" gives ["a", "a/b"]. */
export const ancestors = (id: string): string[] => {
  const parent = parentPath(id)
  return parent ? [...ancestors(parent), parent] : []
}
