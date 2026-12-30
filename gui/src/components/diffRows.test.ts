import { describe, expect, it } from "bun:test"
import { diffRows } from "./diffRows"

const show = (before: string, after: string) =>
  diffRows(before, after).rows.map((row) =>
    row.kind === "skipped"
      ? `~${row.count}`
      : `${row.before ?? "-"} ${row.after ?? "-"} ${{ same: " ", minus: "-", plus: "+" }[row.kind]}${row.parts
          .map(({ text, changed }) => (changed ? `[${text}]` : text))
          .join("")}`,
  )
const lines = (count: number, start = 0) =>
  Array.from({ length: count }, (_, at) => `line ${start + at}`).join("\n")

describe("diffRows", () => {
  it("marks what changed in a line, with the numbers of both versions", () =>
    expect(show('{\n  "total": 40,\n}', '{\n  "total": 41,\n}\n')).toEqual([
      "1 1  {",
      '2 - -  "total": [40],',
      '- 2 +  "total": [41],',
      "3 3  }",
    ]))
  it("adds lines after the one that changed", () =>
    expect(
      show("url: $a/people\nx: 1", "url: $a/users\nparams:\nx: 1"),
    ).toEqual([
      "1 - -url: $a/[people]",
      "- 1 +url: $a/[users]",
      "- 2 +params:",
      "2 3  x: 1",
    ]))
  it("folds long equal parts and keeps counting", () => {
    const text = `a\n${lines(20)}\nb\n${lines(9)}`
    const { rows, changes } = diffRows(
      text,
      text.replace("a\n", "A\n").replace("\nb\n", "\nB\n"),
    )
    expect(changes).toBe(2)
    expect(rows.filter(({ kind }) => kind === "skipped")).toEqual([
      { kind: "skipped", count: 14 },
      { kind: "skipped", count: 6 },
    ])
    expect(rows).toContainEqual({
      kind: "minus",
      before: 22,
      parts: [{ text: "b" }],
      change: 1,
    })
  })
  it("knows a new and an equal text, and ignores the line ends of Windows", () => {
    expect(show("", "a\nb\n")).toEqual(["- 1 +a", "- 2 +b"])
    expect(diffRows("a\r\nb\r\n", "a\nb\n").changes).toBe(0)
    expect(diffRows("", "")).toEqual({ rows: [], changes: 0 })
  })
  it("ends soon for long texts with nothing in common, and long lines", () => {
    const { changes } = diffRows(lines(50_000), lines(50_000, 60_000))
    expect(changes).toBe(1)
    const [minus] = show(`${"x".repeat(5000)}1`, `${"x".repeat(5000)}2`)
    expect(minus).toEndWith("x1")
    expect(minus!.length).toBeLessThan(100)
    // Half a second, but up to 15 times that on a busy runner; minutes without the limit.
  }, 30_000)
})
