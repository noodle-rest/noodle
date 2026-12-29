import { isDeepStrictEqual } from "node:util"
import * as babel from "prettier/plugins/babel"
import * as estree from "prettier/plugins/estree"
import * as yaml from "prettier/plugins/yaml"
import { format } from "prettier/standalone"
import { load } from "../../yaml"
import type { CodeEdit } from "./codeFormatting"

/** Formats a script, or returns null when its code is not valid. */
export async function formatScript(source: string): Promise<CodeEdit[] | null> {
  try {
    const formatted = await format(source, {
      parser: "babel",
      plugins: [babel, estree],
      embeddedLanguageFormatting: "off", // Texts stay as they are.
    })
    return editsBetween(source, withEndOf(source, formatted))
  } catch (error) {
    if (error instanceof SyntaxError) return null
    throw error
  }
}

/** Formats YAML with its comments, or returns null when it is not valid. */
export async function formatYaml(source: string): Promise<CodeEdit[] | null> {
  if (!source.trim()) return [] // Such as a folder without a file.
  try {
    const formatted = withEndOf(
      source,
      await format(source, {
        parser: "yaml",
        plugins: [yaml],
        embeddedLanguageFormatting: "off",
      }),
    )
    // The formatter reads YAML with another parser, which must not change a value.
    if (!isDeepStrictEqual(load(source), load(formatted))) return null
    return editsBetween(source, formatted)
  } catch {
    return null
  }
}

/** A line that was just started at the end stays, with the cursor on it. */
const withEndOf = (source: string, formatted: string) =>
  /\n\s*$/.test(source) ? formatted : formatted.replace(/\n$/, "")

/** Small edits, so that the cursor stays at its code. */
function editsBetween(before: string, after: string): CodeEdit[] {
  const code = (text: string) =>
    Array.from(text.matchAll(/\S/g), ({ index }) => index)
  const [from, to] = [code(before), code(after)]
  const edits: CodeEdit[] = []
  const plain = (char?: string) => (char === "'" ? '"' : char)
  let [start, begin] = [0, 0]
  /** Replaces what is between the last code that both have and this one. */
  const replace = (end: number, stop: number) => {
    while (start < end && begin < stop && before[start] === after[begin]) {
      start++
      begin++
    }
    if (start < end || begin < stop)
      edits.push({
        offset: start,
        length: end - start,
        content: after.slice(begin, stop),
      })
  }
  /** Whether both go on alike, also with other quotes or a semicolon at the end. */
  const same = (i: number, j: number) => {
    if (before[from[i]!] !== after[to[j]!]) return false
    for (let k = 1; k < 4 && i + k < from.length; k++)
      if (plain(before[from[i + k]!]) !== plain(after[to[j + k]!])) return false
    return true
  }
  /** Where both have the same code again, after a semicolon or a quote. */
  const next = (i: number, j: number) => {
    for (let skipped = 1; skipped <= 100; skipped++)
      for (let k = 0; k <= skipped; k++)
        if (same(i + k, j + skipped - k)) return [i + k, j + skipped - k]
    return [from.length, to.length]
  }
  for (let i = 0, j = 0; i < from.length && j < to.length; i++, j++) {
    if (before[from[i]!] !== after[to[j]!])
      [i, j] = next(i, j) as [number, number]
    if (i >= from.length || j >= to.length) break
    replace(from[i]!, to[j]!)
    start = from[i]! + 1
    begin = to[j]! + 1
  }
  replace(before.length, after.length)
  return edits
}
