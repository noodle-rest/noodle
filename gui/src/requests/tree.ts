import type { ScriptPhase } from "../../../src/preRequestScript"
import type { Collection, TreeItem } from "../backend/noodle"

type RequestItem = Extract<TreeItem, { type: "request" }>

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

/** The name of a folder, unless it is gone. */
export function folderNameAt(
  items: TreeItem[],
  path: string,
): string | undefined {
  for (const item of items) {
    if (item.type !== "folder") continue
    if (item.path === path) return item.name
    if (path.startsWith(`${item.path}/`))
      return folderNameAt(item.children, path)
  }
}

export const parentPath = (id: string) =>
  id.slice(0, Math.max(0, id.lastIndexOf("/")))

/** "a/b/c" gives ["a", "a/b"]. */
export const ancestors = (id: string): string[] => {
  const parent = parentPath(id)
  return parent ? [...ancestors(parent), parent] : []
}

/** The nearest auth around a request or folder; the path of the collection is "". */
export function inheritedAuth<T>(auths: Record<string, T>, id: string) {
  // Not auths[path], which a folder named "constructor" would find in every object.
  const path = [...ancestors(id).reverse(), ""].find((path) =>
    Object.hasOwn(auths, path),
  )
  return path === undefined ? undefined : { path, ...auths[path]! }
}

/** Whose scripts run before that of a request, in order; the path of the collection is "". */
export const scriptsBefore = (
  scripts: Collection["scripts"],
  id: string,
  phase: ScriptPhase,
) =>
  ["", ...ancestors(id)]
    .filter(
      (path) =>
        Object.hasOwn(scripts, path) && scripts[path]!.phases.includes(phase),
    )
    .map((path) => ({ path, name: scripts[path]!.name }))

/** Its ID, or the path of a folder with a "/" at the end. */
export const placeOf = (item: TreeItem) =>
  item.type === "request" ? item.id : `${item.path}/`

/** The place of a request or folder after `from` moved to `to`, with all inside. */
export const movedPlace = (place: string, from: string, to: string) =>
  place === from || (from.endsWith("/") && place.startsWith(from))
    ? to + place.slice(from.length)
    : place

export const pickKeys = <T>(
  all: Record<string, T>,
  isPicked: (key: string) => boolean,
): Record<string, T> =>
  Object.fromEntries(Object.entries(all).filter(([key]) => isPicked(key)))

/** Where a request or folder goes in another folder. */
export const placeIn = (parent: string, from: string) =>
  `${parent && `${parent}/`}${/[^/]+\/?$/.exec(from)![0]}`

export interface Target {
  /** The folder where it goes; empty for the root. */
  parent: string
  /** The neighbor that comes next, null for the last place, or else its place by name. */
  before?: string | null
}

const withoutSlash = (place: string) => place.replace(/\/$/, "")

function childrenOf(items: TreeItem[], path: string): TreeItem[] {
  for (const item of items)
    if (item.type === "folder" && `${path}/`.startsWith(placeOf(item)))
      return item.path === path
        ? item.children
        : childrenOf(item.children, path)
  return path ? [] : items
}

/** Those that a request or folder can stand between: folders come before requests. */
const neighbors = (items: TreeItem[], parent: string, place: string) =>
  childrenOf(items, parent)
    .map(placeOf)
    .filter((other) => other.endsWith("/") === place.endsWith("/"))

/**
 * Where what is dragged lands on a row, or below the last one without `over`.
 * `at` is the place of the pointer in the row, from 0 to 1. Null where it cannot
 * go or already is.
 */
export function dropTarget(
  items: TreeItem[],
  from: string,
  over?: { place: string; at: number; expanded?: boolean },
): Target | null {
  const target = targetAt(items, from, over)
  const isFolder = from.endsWith("/")
  if (isFolder && `${target.parent}/`.startsWith(from)) return null
  if (target.parent !== parentPath(withoutSlash(from))) return target
  const all = neighbors(items, target.parent, from)
  const next = all[all.indexOf(from) + 1] ?? null
  const { before } = target
  return before === undefined || before === from || before === next
    ? null
    : target
}

function targetAt(
  items: TreeItem[],
  from: string,
  over?: { place: string; at: number; expanded?: boolean },
): Target {
  if (!over) return { parent: "", before: null }
  const { place, at, expanded } = over
  const isFolder = from.endsWith("/")
  const parent = parentPath(withoutSlash(place))
  const after = () => {
    const all = neighbors(items, parent, from)
    return all[all.indexOf(place) + 1] ?? null
  }
  if (!place.endsWith("/")) {
    if (isFolder) return { parent, before: null }
    return { parent, before: at < 0.5 ? place : after() }
  }
  if (isFolder && at < 0.25) return { parent, before: place }
  // Below an expanded folder are its own rows.
  if (isFolder && at > 0.75 && !expanded) return { parent, before: after() }
  return { parent: withoutSlash(place) }
}

/** Where a drop shows: in a folder, or at an edge of a row with all below it. */
export function dropMark(
  items: TreeItem[],
  from: string,
  { parent, before }: Target,
): { place: string; side: "in" | "above" | "below" } {
  if (before === undefined) return { place: `${parent}/`, side: "in" }
  if (before) return { place: before, side: "above" }
  const last = neighbors(items, parent, from).at(-1)
  if (last) return { place: last, side: "below" }
  // The first of its kind: a request goes below the folders, a folder above the requests.
  const all = childrenOf(items, parent).map(placeOf)
  return from.endsWith("/")
    ? { place: all[0]!, side: "above" }
    : { place: all.at(-1)!, side: "below" }
}

/** Where an arrow moves a request or folder: along its neighbors, into the folder above, or out of its own. */
export function arrowTarget(
  items: TreeItem[],
  from: string,
  arrow: string,
): Target | null {
  const parent = parentPath(withoutSlash(from))
  const all = neighbors(items, parent, from)
  const at = all.indexOf(from)
  if (arrow === "up") return at > 0 ? { parent, before: all[at - 1] } : null
  if (arrow === "down")
    return at < all.length - 1 ? { parent, before: all[at + 2] ?? null } : null
  const isFolder = from.endsWith("/")
  if (arrow === "right") {
    const into = isFolder ? all[at - 1] : neighbors(items, parent, "/").at(-1)
    return into ? { parent: withoutSlash(into) } : null
  }
  if (!parent) return null
  const outer = parentPath(parent)
  if (!isFolder) return { parent: outer }
  const around = neighbors(items, outer, from)
  return {
    parent: outer,
    before: around[around.indexOf(`${parent}/`) + 1] ?? null,
  }
}
