/** Where an item stands among its neighbors: requests by file name, folders by their name. */
export interface Placed {
  seq?: number
  name: string
}

/** Those with a `seq` first; the others, and equal ones, by name. */
export const byPlace = (a: Placed, b: Placed): number =>
  (a.seq === b.seq ? 0 : (a.seq ?? Infinity) - (b.seq ?? Infinity)) ||
  a.name.localeCompare(b.name)

/** The `seq` of each item that gives this order, with as few changes as possible. */
export function placesFor(items: Placed[]): (number | undefined)[] {
  // Those at the end that are in order by name do not need one.
  let end = items.length
  while (
    end > 0 &&
    items[end - 1]!.seq === undefined &&
    (end === items.length || byPlace(items[end - 1]!, items[end]!) < 0)
  )
    end--
  let last = -Infinity
  return items.map(({ seq }, index) => {
    if (index >= end) return undefined
    // Near the end of the safe integers, the next one would be the same number.
    const isUsable =
      seq !== undefined &&
      seq > last &&
      seq < Number.MAX_SAFE_INTEGER - items.length
    last = isUsable ? seq : Math.max(Math.floor(last) + 1, 1)
    return last
  })
}

/**
 * The YAML of a request or folder with another `seq`, with its comments. Text
 * with an unusual layout can come back wrong, so check that it still parses.
 */
export function withSeq(
  kind: "request" | "folder",
  text: string,
  seq?: number,
): string {
  const newline = text.includes("\r\n") ? "\r\n" : "\n"
  const own = seq === undefined ? [] : [`seq: ${seq}${newline}`]
  /** In the place of an old one, whose comment stays. */
  const instead = (old: string) => {
    const comment = /[ \t]+#[^\r\n]*/.exec(old)?.[0]
    if (!comment) return own
    return [
      `${own.length ? `seq: ${seq}${comment}` : comment.trim()}${newline}`,
    ]
  }
  // Each with its own end.
  const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? []
  const find = (pattern: RegExp) =>
    lines.findIndex((line) => pattern.test(line))
  if (kind === "request") {
    const at = find(/^seq[ \t]*:/)
    if (at >= 0) lines.splice(at, 1, ...instead(lines[at]!))
    else lines.splice(find(/^method[ \t]*:/), 0, ...own)
    return lines.join("")
  }
  const meta = find(/^meta[ \t]*:/)
  const next = lines.findIndex((line, i) => i > meta && /^[^\s#]/.test(line))
  const end = next < 0 ? lines.length : next
  /** The fields of `meta`. */
  const fields = lines
    .map((line, at) => ({
      at,
      line,
      indent: /^[ \t]+(?=[^\s#])/.exec(line)?.[0],
    }))
    .filter(({ at, indent }) => meta >= 0 && at > meta && at < end && indent)
  const last = fields.at(-1)
  if (!last) return own.length ? `meta:${newline}  ${own[0]}${text}` : text
  const placed = (lines: string[]) => lines.map((line) => last.indent + line)
  const field = fields.find(({ line }) => /^[ \t]+seq[ \t]*:/.test(line))
  if (field) {
    lines.splice(field.at, 1, ...placed(instead(field.line)))
    // An empty `meta` is not valid.
    if (!own.length && fields.length === 1) lines.splice(meta, 1)
  } else if (own.length) {
    if (!last.line.endsWith("\n")) lines[last.at] += newline
    lines.splice(last.at + 1, 0, ...placed(own))
  }
  return lines.join("")
}
