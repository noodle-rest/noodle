/** Where a key moves in a menu: arrows, Home, End, or the first letter of an item. */
export function menuTarget(labels: string[], at: number, key: string) {
  const last = labels.length - 1
  if (key === "ArrowDown") return at >= last ? 0 : at + 1
  if (key === "ArrowUp") return at <= 0 ? last : at - 1
  if (key === "Home") return 0
  if (key === "End") return last
  if (key.length !== 1 || key === " ") return -1
  const starts = (label: string) =>
    label.toLowerCase().startsWith(key.toLowerCase())
  const next = labels.findIndex((label, i) => i > at && starts(label))
  return next < 0 ? labels.findIndex(starts) : next
}
