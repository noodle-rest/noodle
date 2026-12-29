import type {
  Collection,
  RunPlace,
  RunResult,
  RunStep,
  TreeItem,
} from "../backend/noodle"
import { parentPath } from "../requests/tree"
import { elapsed } from "../response/units"

/** What to run, and how. */
export interface RunOptions {
  /** The checked requests; null for all, also those that are new. */
  chosen: string[] | null
  /** What the filter hides does not run. */
  filter: string
  /** Empty for none. */
  dataPath: string
  delayMs: number
  failFast: boolean
}

export const NO_OPTIONS: RunOptions = {
  chosen: null,
  filter: "",
  dataPath: "",
  delayMs: 0,
  failFast: false,
}

export interface RunRow extends RunPlace {
  key: string
  state: "waiting" | "sending" | "passed" | "failed" | "cancelled" | "skipped"
  status?: number
  timeMs?: number
}

export interface Run {
  /** For `cancel`, and to tell one run from another. */
  id: number
  environment?: string
  rows: RunRow[]
  running: boolean
  stopping?: boolean
  result?: Extract<RunResult, { summary: unknown }>
}

const keyOf = ({ id, iteration = 0 }: RunPlace) => `${iteration} ${id}`

/** The rows after a step. The others stay the same objects, so that they are not drawn again. */
export function takeStep(rows: RunRow[], step: RunStep): RunRow[] {
  if (step.type === "start") {
    const { requests, iterations } = step
    return Array.from({ length: iterations ?? 1 }, (_, at) =>
      requests.map(({ id, stage }): RunRow => {
        const iteration = iterations === undefined ? undefined : at
        const key = keyOf({ id, iteration })
        return { key, id, stage, iteration, state: "waiting" }
      }),
    ).flat()
  }
  const key = keyOf(step)
  return rows.map((row) => {
    if (row.key !== key) return row
    if (step.type !== "done") return { ...row, state: step.type }
    const { outcome: state, status, timeMs } = step
    return { ...row, state, status, timeMs }
  })
}

/** A request as both lists show it: with its folder, and its tags. */
export interface RunItem {
  id: string
  name: string
  method: string
  /** The path of its folder; empty outside of one. */
  folder: string
  /** The names from the outermost folder to its own. */
  folders: string[]
  /** All of them, with those of its folders. */
  tags: string[]
  /** Those that every request in its folder has. */
  folderTags: string[]
  /** It always runs. */
  hook?: "setup" | "teardown"
}

/** The requests in the order in which they run. */
export function runItems({
  tree,
  tags,
  hooks,
}: Pick<Collection, "tree" | "tags" | "hooks">): RunItem[] {
  const inside = (
    items: TreeItem[],
    folder: string,
    folders: string[],
  ): RunItem[] =>
    items.flatMap((item) =>
      item.type === "folder"
        ? inside(item.children, item.path, [...folders, item.name])
        : [
            {
              ...{ id: item.id, name: item.name, method: item.method },
              ...{ folder, folders, tags: tags[item.id] ?? [] },
              folderTags: tags[`${folder}/`] ?? [],
              hook:
                item.id === hooks.setup
                  ? "setup"
                  : item.id === hooks.teardown
                    ? "teardown"
                    : undefined,
            },
          ],
    )
  const items = inside(tree, "", [])
  const hook = (name: RunItem["hook"]) => items.filter((it) => it.hook === name)
  return [...hook("setup"), ...hook(undefined), ...hook("teardown")]
}

/** A request that was renamed or deleted since it ran still has its ID. */
export const goneItem = (id: string): RunItem => {
  const folder = parentPath(id)
  return {
    ...{ id, name: id.slice(folder ? folder.length + 1 : 0), method: "" },
    ...{ folder, folders: folder ? folder.split("/") : [] },
    ...{ tags: [], folderTags: [] },
  }
}

/** What follows each other in the same folder. */
export function groupsOf<T>(
  rows: T[],
  itemOf: (row: T) => RunItem,
): { item: RunItem; rows: T[] }[] {
  const groups: { item: RunItem; rows: T[] }[] = []
  for (const row of rows) {
    const item = itemOf(row)
    const last = groups.at(-1)
    if (last?.item.folder === item.folder) last.rows.push(row)
    else groups.push({ item, rows: [row] })
  }
  return groups
}

/** How many requests have each tag. */
export function tagCounts(items: RunItem[]): [tag: string, count: number][] {
  const counts = new Map<string, number>()
  for (const tag of items.flatMap(({ tags }) => tags))
    counts.set(tag, (counts.get(tag) ?? 0) + 1)
  return [...counts].sort(([a], [b]) => a.localeCompare(b))
}

/** "#smoke list" in parts. A tag can have spaces, so its name has to be known. */
function filterParts(filter: string, known: string[]) {
  const parts: string[] = []
  let rest = filter.trim()
  while (rest) {
    const tag = known
      .filter(
        (tag) =>
          rest.startsWith(`#${tag}`) && !/^\S/.test(rest.slice(tag.length + 1)),
      )
      .sort((a, b) => b.length - a.length)[0]
    const part = tag === undefined ? /^\S+/.exec(rest)![0] : `#${tag}`
    parts.push(part)
    rest = rest.slice(part.length).trimStart()
  }
  return parts
}

/** Where the tag at the end of a text starts, or -1. A tag can have a `#` inside. */
export const lastTagStart = (text: string) =>
  ` ${text}`.replace(/\s/g, " ").lastIndexOf(" #")

/** Where the whole tags of the filter are, with their `#`. */
export function tagPlaces(filter: string, known: string[]) {
  let end = 0
  return filterParts(filter, known).flatMap((part) => {
    const start = filter.indexOf(part, end)
    end = start + part.length
    return part.startsWith("#") && known.includes(part.slice(1))
      ? [{ start, end }]
      : []
  })
}

/** The tags in the filter, as they are written. */
export const filterTags = (filter: string, known: string[]) =>
  known.filter((tag) => filterParts(filter, known).includes(`#${tag}`))

/** Adds a tag to the filter, or takes it away. */
export function toggleTag(filter: string, tag: string, known: string[]) {
  const parts = filterParts(filter, known)
  const others = parts.filter((part) => part !== `#${tag}`)
  return (others.length < parts.length ? others : [...parts, `#${tag}`]).join(
    " ",
  )
}

/** Whether a request has every part of the filter in its name, its folders, or its tags. */
export function filterOf(
  filter: string,
  items: RunItem[],
): (item: RunItem) => boolean {
  // Only that folder, not also what has its name in another place.
  if (filter.endsWith("/") && items.some(({ id }) => id.startsWith(filter)))
    return ({ id }) => id.startsWith(filter)
  const known = tagCounts(items).map(([tag]) => tag)
  const tests = filterParts(filter, known).map((part) => {
    const name = part.slice(1)
    if (part.startsWith("#") && known.includes(name))
      return (item: RunItem) => item.tags.includes(name)
    const text = part.toLowerCase()
    // The start of a tag, which is still being typed.
    if (text.startsWith("#"))
      return ({ tags }: RunItem) =>
        tags.some((tag) => `#${tag}`.toLowerCase().startsWith(text))
    return ({ id, name, folders, tags }: RunItem) =>
      [folders.join("/"), id, name, ...tags].some((it) =>
        it.toLowerCase().includes(text),
      )
  })
  return (item) => tests.every((has) => has(item))
}

/** Checks these requests, or unchecks them when all of them are. */
export function toggled(
  items: RunItem[],
  { chosen }: Pick<RunOptions, "chosen">,
  ids: string[],
): string[] {
  // What the filter hides keeps its check for when it changes.
  const before = new Set(chosen ?? items.map(({ id }) => id))
  const on = !ids.every((id) => before.has(id))
  for (const id of ids) {
    if (on) before.add(id)
    else before.delete(id)
  }
  return [...before]
}

const count = (rows: RunRow[], state: RunRow["state"]) =>
  rows.filter((row) => row.state === state).length

/** "7 of 11" */
export const progressText = ({ rows }: Run) =>
  `${rows.length - count(rows, "waiting") - count(rows, "sending")} of ${rows.length}`

/** How a run ended: "1.42 s", after what did not run. */
export function endText({ rows, result }: Run) {
  const skipped = count(rows, "skipped")
  const time = elapsed(result?.summary.durationMs ?? 0)
  if (result?.cancelled) return `Stopped after ${time}`
  return skipped ? `${skipped} skipped, ${time}` : time
}
