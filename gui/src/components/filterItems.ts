const wordsOf = (query: string) => query.split(/\s+/).filter(Boolean)

/** The text in parts: those at odd places are what the query found. */
export function matchParts(text: string, query: string): string[] {
  const words = wordsOf(query)
    // The longest first, because the first one that fits wins.
    .sort((a, b) => b.length - a.length)
    .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  return words.length
    ? text.split(new RegExp(`(${words.join("|")})`, "gi"))
    : [text]
}

/** Keeps the items that contain every typed word; matches in the label come first. */
export function filterItems<
  T extends {
    label: string
    detail?: string
    keywords?: string
    method?: string
  },
>(items: T[], query: string): T[] {
  const words = wordsOf(query.toLowerCase())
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
