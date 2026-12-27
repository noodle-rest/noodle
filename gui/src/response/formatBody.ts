import { formatJson } from "../../../src/lang/formatJson"
import { bodyFiletype } from "../../../src/ui/format"

/** Larger bodies stay as they are, without colors. */
const FORMAT_LIMIT = 5 * 1024 * 1024

export function bodyLanguage(
  text: string,
  headers: Record<string, string>,
): "json" | "xml" | undefined {
  if (text.length > FORMAT_LIMIT) return
  if (/^\s*[[{]/.test(text)) return "json"
  return bodyFiletype(headers) === "xml" ? "xml" : undefined
}

/** The indentation of very deep values would fill the memory. */
const longest = (text: string) => 10 * text.length + 10_000

/** The body with line breaks and indentation, or nothing when that changes nothing. */
export function formatBody(text: string, headers: Record<string, string>) {
  const language = bodyLanguage(text, headers)
  if (!language) return
  const formatted = language === "json" ? formatJson(text) : formatXml(text)
  return formatted.length > longest(text) || formatted.trim() === text.trim()
    ? undefined
    : formatted
}

// Something without its end takes the rest, so that no text is read twice.
const XML_PART =
  /<!--[^]*?(?:-->|$)|<!\[CDATA\[[^]*?(?:\]\]>|$)|<\?[^]*?(?:\?>|$)|<(?:[^<>"']|"[^"]*"|'[^']*')*>|[^<]+/y

/** Moves only the space between tags: an element with text of its own stays as it is. */
export function formatXml(text: string): string {
  const parts: string[] = []
  XML_PART.lastIndex = 0
  while (XML_PART.lastIndex < text.length) {
    const part = XML_PART.exec(text)?.[0]
    if (!part) return text
    parts.push(part)
  }
  const isText = (part: string) => !/^<(?!!\[CDATA)/.test(part)
  const isOpen = (part: string) => /^<[^!?/]/.test(part) && !part.endsWith("/>")
  const nameOf = (part: string) => /^<\/?([^\s/>]*)/.exec(part)![1]

  /** The elements whose content is only other elements. */
  const groups = new Set<number>()
  const open: { at: number; hasText: boolean; hasChild: boolean }[] = []
  for (const [at, part] of parts.entries()) {
    const parent = open.at(-1)
    if (part.startsWith("</")) {
      if (!parent || nameOf(parts[parent.at]!) !== nameOf(part)) return text
      open.pop()
      if (parent.hasChild && !parent.hasText) groups.add(parent.at)
    } else if (isText(part)) {
      // Not trim(), which also takes other spaces, such as a non-breaking one.
      if (!/[^ \t\r\n]/.test(part)) continue
      if (!parent) return text
      parent.hasText = true
    } else {
      if (parent) parent.hasChild = true
      if (isOpen(part))
        open.push({
          at,
          hasText: /\sxml:space\s*=\s*["']preserve/.test(part),
          hasChild: false,
        })
    }
  }
  if (open.length) return text

  let result = ""
  let depth = 0
  /** How many open elements stay as they are. */
  let kept = 0
  const line = (part: string) => {
    result += `${result && "\n"}${"  ".repeat(depth)}${part}`
  }
  for (const [at, part] of parts.entries()) {
    if (result.length > longest(text)) return text
    if (kept) {
      result += part
      if (isOpen(part)) kept++
      else if (part.startsWith("</")) kept--
    } else if (part.startsWith("</")) {
      depth--
      line(part)
    } else if (!isText(part)) {
      line(part)
      if (groups.has(at)) depth++
      else if (isOpen(part)) kept = 1
    }
  }
  return result
}
