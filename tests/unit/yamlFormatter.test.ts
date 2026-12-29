import { describe, expect, it } from "bun:test"
import { formatYaml } from "../../src/ui/editor/scriptFormatter"

async function formatted(source: string) {
  const edits = await formatYaml(source)
  return edits?.reduceRight(
    (text, { offset, length, content }) =>
      text.slice(0, offset) + content + text.slice(offset + length),
    source,
  )
}

describe("formatYaml", () => {
  it("keeps comments, scripts, and bodies", async () => {
    const source =
      "# mine\nname:   'it'  # here\nheaders:\n    A:   {value: $x,enabled: false}\n\n\n\nbody: |-\n    {\n      \"a\":   1\n    }\nassert:\n- expression:   status\n  operator: isNumber"
    expect(await formatted(source)).toBe(
      '# mine\nname: "it" # here\nheaders:\n  A: { value: $x, enabled: false }\n\nbody: |-\n  {\n    "a":   1\n  }\nassert:\n  - expression: status\n    operator: isNumber',
    )
    expect(await formatted("a: 1\n")).toBe("a: 1\n")
    // The spaces at the end are a part of the text.
    expect(await formatted("b:   1\na: |-\n  c   ")).toBe("b: 1\na: |-\n  c   ")
    expect(await formatted("")).toBe("")
  })

  it("refuses YAML that is not valid", async () => {
    expect(await formatYaml("a: [")).toBeNull()
    expect(await formatYaml("a: 1\na: 2\n")).toBeNull()
  })
})
