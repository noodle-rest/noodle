import type { YamlField, YamlFields } from "../../../src/ui/editor/yamlFields"

/** Where the cursor is in the YAML of a request or folder. */
export interface YamlPlace {
  /** The fields around it, from the top. "-" is an item of a list. */
  path: string[]
  /** The values of the fields beside it, by name. */
  beside: Map<string, string>
  /** The field whose value has the cursor; without it, the cursor is in a name. */
  field?: string
  /** Where the name or value starts, and what it has before the cursor. */
  from: number
  typed: string
}

interface Level {
  indent: number
  name: string
  beside: Map<string, string>
}

const PAIR =
  /^("(?:\\.|[^"\\])*"\s*|'(?:''|[^'])*'\s*|[^\s"'#{}[\],][^#]*?):(\s+|$)/
const BLOCK_TEXT = /^[|>][-+\d]*\s*(#.*)?$/
const COMMENT = /^("(?:\\.|[^"\\])*"|'(?:''|[^'])*'|(?!["']).*?)(?:^|\s)#.*$/
const bare = (text: string) => text.trim().replace(/^(["'])(.*)\1$/, "$2")

/**
 * Finds the place by the indentation of the lines, because a text that is being
 * typed is seldom valid. Null inside of a text of many lines or a comment.
 */
export function yamlPlace(text: string, cursor: number): YamlPlace | null {
  const levels: Level[] = [{ indent: -1, name: "", beside: new Map() }]
  let place: YamlPlace | null = null
  /** The indentation of the field with a text of many lines, whose lines have more. */
  let block: number | null = null
  let start = 0
  for (const line of text.split("\n")) {
    const at = cursor - start
    const here = at >= 0 && at <= line.length
    const typed = here ? line.slice(0, at) : ""
    let column = line.search(/\S/)
    const blank = column < 0
    if (blank) column = at
    const lineStart = start
    start += line.length + 1
    if (block !== null) {
      if (blank ? !here || column > block : column > block) continue
      block = null
    }
    if ((blank && !here) || line[column] === "#") continue
    let dash
    while ((dash = /^-(\s+|$)/.exec(line.slice(column)))) {
      const indent = column
      // A list can start at the column of its field.
      levels.length =
        levels.findLastIndex(
          (level) =>
            level.indent < indent ||
            (level.indent === indent && level.name !== "-"),
        ) + 1
      levels.push({ indent, name: "-", beside: new Map() })
      block = BLOCK_TEXT.test(line.slice(column + dash[0].length))
        ? indent
        : null
      column += dash[0].length
    }
    const rest = line.slice(column)
    // The dash itself has no name and no value.
    if (here && at < column) continue
    if (!rest && !here) continue
    const depth = levels.findLastIndex(({ indent }) => indent < column) + 1
    const { beside } = levels[depth - 1]!
    const path = levels.slice(1, depth).map(({ name }) => name)
    const pair = PAIR.exec(rest)
    const name = pair && bare(pair[1]!)
    if (here) {
      const before = PAIR.exec(typed.slice(column))
      if (before && /\s$/.test(before[0]))
        place = valuePlace(
          { path, beside, field: bare(before[1]!) },
          lineStart + column + before[0].length,
          typed.slice(column + before[0].length),
        )
      else if (/^[\w-]*$/.test(typed.slice(column)))
        place = {
          path,
          beside,
          from: lineStart + column,
          typed: typed.slice(column),
        }
    }
    if (!pair) continue
    levels.length = depth
    const value = rest.slice(pair[0].length)
    beside.set(name!, bare(value.replace(COMMENT, "$1")))
    levels.push({ indent: column, name: name!, beside: new Map() })
    if (BLOCK_TEXT.test(value)) block = column
  }
  return place
}

function valuePlace(
  {
    path,
    beside,
    field,
  }: Required<Pick<YamlPlace, "path" | "beside" | "field">>,
  from: number,
  typed: string,
): YamlPlace | null {
  if (/^[|>]/.test(typed) || COMMENT.test(typed)) return null
  // Fields in one line, like { value: a, enabled: false }.
  if (typed.startsWith("{")) {
    const parts = typed.slice(1).split(",")
    const last = parts.pop()!
    const pairs = parts.flatMap((part) => {
      const pair = PAIR.exec(part.trim())
      return pair
        ? [[bare(pair[1]!), bare(part.trim().slice(pair[0].length))]]
        : []
    }) as [string, string][]
    const inside = { path: [...path, field], beside: new Map(pairs) }
    const name = last.trimStart()
    const nameFrom = from + typed.length - name.length
    const pair = PAIR.exec(name)
    if (pair && /\s$/.test(pair[0]))
      return valuePlace(
        { ...inside, field: bare(pair[1]!) },
        nameFrom + pair[0].length,
        name.slice(pair[0].length),
      )
    return /^[\w-]*$/.test(name)
      ? { ...inside, from: nameFrom, typed: name }
      : null
  }
  const quote = /^["']/.test(typed) ? 1 : 0
  return { path, beside, field, from: from + quote, typed: typed.slice(quote) }
}

/** The value at the cursor: how it is written, up to its end, and what it says. */
export function yamlValue(text: string, { from, typed }: YamlPlace) {
  const before = text.slice(text.lastIndexOf("\n", from - 1) + 1, from)
  const quote = /["']$/.exec(before)?.[0]
  const rest = text.slice(from + typed.length).split("\n", 1)[0]!
  const end =
    quote === '"'
      ? /^(?:\\.|[^"\\])*/
      : quote
        ? /^(?:''|[^'])*/
        : // In a line like { value: a, enabled: false }, the next field stays.
          before.includes("{")
          ? /^[^,}]*?(?=[,}]|\s#|$)/
          : /^.*?(?=\s#|$)/
  const after = end.exec(rest)![0]
  const written = typed + (quote ? after : after.trimEnd())
  return {
    quote,
    written,
    value:
      quote === '"'
        ? written.replace(/\\(?:["\\bfnrt]|u[\da-f]{4})/g, (escape) =>
            JSON.parse(`"${escape}"`),
          )
        : quote
          ? written.replaceAll("''", "'")
          : written,
  }
}

/** Writes a path as a value, which without quotes can end at a " #" or not be valid. */
export function writtenPath(path: string, quote?: string): string {
  if (quote === "'") return path.replaceAll("'", "''")
  const escaped = JSON.stringify(path).slice(1, -1)
  if (quote) return escaped
  return /^[./][\w./ -]*$/.test(path) && !path.endsWith(" ")
    ? path
    : `"${escaped}"`
}

const inside = (
  { fields, byType }: YamlField,
  beside?: Map<string, string>,
): YamlFields | undefined => {
  if (!byType) return fields
  // Only the last field has its type; another one is inside of what one type has.
  if (!beside) return Object.assign({}, ...Object.values(byType))
  return byType[beside.get("type") ?? ""] ?? byType.none
}

/** The fields that can be at the place. */
export function fieldsAt(
  root: YamlFields,
  { path, beside }: Pick<YamlPlace, "path" | "beside">,
): YamlFields | undefined {
  let field: YamlField = { fields: root }
  for (const name of path) {
    const { list, entries } = field
    field =
      name === "-"
        ? { fields: typeof list === "object" ? list : undefined }
        : (inside(field)?.[name] ?? { fields: entries })
  }
  return inside(field, beside)
}

const TOP = /^(["']?)(\w+)\1\s*:/

/**
 * The same text, in which only the fields with this kind of variables keep their
 * "$". A script, the name of a header, or a comment uses it for something else.
 */
export function variableText(
  text: string,
  fields: YamlFields,
  kind: YamlField["variables"],
): string {
  const without = (part: string) => part.replaceAll("$", " ")
  let field: YamlField | undefined
  let isHeaders = false
  /** The indentation of the field with a text of many lines, which has no comments. */
  let block: number | null = null
  return text
    .split("\n")
    .map((line) => {
      const top = TOP.exec(line)
      if (top) {
        field = fields[top[2]!]
        isHeaders = top[2] === "headers"
      }
      const keeps = field?.variables === kind
      const indent = line.search(/\S/)
      if (block !== null && (indent < 0 || indent > block))
        return keeps ? line : without(line)
      const column = /^\s*(?:-\s+)*/.exec(line)![0].length
      const rest = line.slice(column)
      const pair = PAIR.exec(rest)
      const start = column + (pair?.[0].length ?? 0)
      const value = line.slice(start)
      block = BLOCK_TEXT.test(value) ? column - (pair ? 0 : 1) : null
      if (!keeps || !line.includes("$")) return without(line)
      const { list } = field!
      const inner = pair && typeof list === "object" && list[bare(pair[1]!)]
      if (inner && inner.is === "expression") return without(line)
      const name = line.slice(0, start)
      return (
        (isHeaders ? without(name) : name) +
        value.replace(
          /"(?:\\.|[^"\\])*"|'(?:''|[^'])*'|(?:^|\s)#.*$/g,
          (part) => (/^["']/.test(part) ? part : without(part)),
        )
      )
    })
    .join("\n")
}
