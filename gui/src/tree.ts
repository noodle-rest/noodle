import type { RequestItem, TreeItem } from "./noodle"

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

export function findRequest(
  items: TreeItem[],
  id: string | null,
): RequestItem | undefined {
  for (const item of items) {
    if (item.type === "request") {
      if (item.id === id) return item
      continue
    }
    const found = findRequest(item.children, id)
    if (found) return found
  }
  return undefined
}
