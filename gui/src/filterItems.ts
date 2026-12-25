/** Keeps the items that contain every typed word; matches in the label come first. */
export function filterItems<
  T extends {
    label: string
    detail?: string
    keywords?: string
    method?: string
  },
>(items: T[], query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return items
  const has = (text: string) =>
    words.every((word) => text.toLowerCase().includes(word))
  const inLabel = items.filter((item) => has(item.label))
  const elsewhere = items.filter(
    (item) =>
      !has(item.label) &&
      has(
        `${item.label} ${item.detail ?? ""} ${item.keywords ?? ""} ${item.method ?? ""}`,
      ),
  )
  return [...inLabel, ...elsewhere]
}
