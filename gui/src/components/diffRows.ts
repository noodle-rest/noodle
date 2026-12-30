import { diffArrays, diffWordsWithSpace } from "diff"

/** A part of a line, and whether the other version has something else there. */
export interface DiffPart {
  text: string
  changed?: boolean
}
export type DiffRow =
  | {
      kind: "same" | "minus" | "plus"
      /** The number of the line in each version that has it. */
      before?: number
      after?: number
      parts: DiffPart[]
      /** At its first line, the number of the change, from 0. */
      change?: number
    }
  | { kind: "skipped"; count: number }

/** The equal lines that stay around a change. */
const CONTEXT = 3
/** More edits than this take too long to find, so then all of it is a change. */
const MAX_EDITS = 3000
/** The words of longer lines are not compared, and only this much of a line shows. */
const MAX_LINE = 1000

const linesOf = (text: string) =>
  text ? text.replace(/\r?\n$/, "").split(/\r?\n/) : []

interface Block {
  added?: boolean
  removed?: boolean
  value: string[]
}

function blocksOf(before: string[], after: string[]): Block[] {
  const found = diffArrays(before, after, { maxEditLength: MAX_EDITS })
  if (found) return found
  let start = 0
  while (start < before.length && before[start] === after[start]) start++
  let end = 0
  const most = Math.min(before.length, after.length) - start
  while (end < most && before.at(-1 - end) === after.at(-1 - end)) end++
  return [
    { value: before.slice(0, start) },
    { removed: true, value: before.slice(start, before.length - end) },
    { added: true, value: after.slice(start, after.length - end) },
    { value: before.slice(before.length - end) },
  ].filter(({ value }) => value.length)
}

/** What two versions of a line have at the same place, cut to where they first differ. */
function compareLines(before: string, after: string): [DiffPart[], DiffPart[]] {
  if (Math.max(before.length, after.length) > MAX_LINE) {
    let at = 0
    while (at < before.length && before[at] === after[at]) at++
    const from = Math.max(0, at - 40)
    return [[{ text: cut(before, from) }], [{ text: cut(after, from) }]]
  }
  const words = diffWordsWithSpace(before, after)
  const same = words.reduce(
    (sum, { added, removed, value }) =>
      added || removed ? sum : sum + value.trim().length,
    0,
  )
  // Two lines with little in common are not versions of one another.
  if (same * 3 < Math.min(before.trim().length, after.trim().length))
    return [[{ text: before }], [{ text: after }]]
  const side = (other: "added" | "removed", own: "added" | "removed") =>
    words
      .filter((word) => !word[other])
      .map((word) => ({
        text: word.value,
        ...(word[own] && { changed: true }),
      }))
  return [side("added", "removed"), side("removed", "added")]
}

const cut = (line: string, from = 0) =>
  `${from ? "…" : ""}${line.slice(from, from + MAX_LINE)}${line.length > from + MAX_LINE ? "…" : ""}`

/** The lines of two texts side by side in one list, and how many changes it has. */
export function diffRows(before: string, after: string) {
  const rows: DiffRow[] = []
  let [old, now, changes] = [0, 0, 0]
  const blocks = blocksOf(linesOf(before), linesOf(after))
  for (let at = 0; at < blocks.length; at++) {
    const block = blocks[at]!
    if (!block.added && !block.removed) {
      const add = (lines: string[]) => {
        for (const line of lines)
          rows.push({
            kind: "same",
            before: ++old,
            after: ++now,
            parts: [{ text: cut(line) }],
          })
      }
      const head = at ? CONTEXT : 0
      const tail = at < blocks.length - 1 ? CONTEXT : 0
      const { value } = block
      const count = value.length - head - tail
      // A line that says that one or two are missing would save nothing.
      if (count < 3) add(value)
      else {
        add(value.slice(0, head))
        rows.push({ kind: "skipped", count })
        old += count
        now += count
        add(value.slice(value.length - tail))
      }
      continue
    }
    const next = blocks[at + 1]
    const isPair = !!next && (block.added ? next.removed : next.added)
    if (isPair) at++
    const removed = (block.removed ? block : isPair ? next : undefined)?.value
    const added = (block.added ? block : isPair ? next : undefined)?.value
    const pairs = Array.from(
      { length: Math.min(removed?.length ?? 0, added?.length ?? 0) },
      (_, line) => compareLines(removed![line]!, added![line]!),
    )
    const start = rows.length
    removed?.forEach((line, i) =>
      rows.push({
        kind: "minus",
        before: ++old,
        parts: pairs[i]?.[0] ?? [{ text: cut(line) }],
      }),
    )
    added?.forEach((line, i) =>
      rows.push({
        kind: "plus",
        after: ++now,
        parts: pairs[i]?.[1] ?? [{ text: cut(line) }],
      }),
    )
    const first = rows[start]!
    if (first.kind !== "skipped") first.change = changes++
  }
  return { rows, changes }
}
