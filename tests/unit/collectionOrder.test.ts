import { describe, expect, it } from "bun:test"
import {
  byPlace,
  placesFor,
  withSeq,
  type Placed,
} from "../../src/collectionOrder"

const items = (text: string): Placed[] =>
  text.split(" ").map((part) => {
    const [name, seq] = part.split(":")
    return { name: name!, seq: seq === undefined ? undefined : Number(seq) }
  })

describe("placesFor", () => {
  it.each([
    // By name already, so nothing needs a place.
    ["a b c", [undefined, undefined, undefined]],
    ["b a c", [1, undefined, undefined]],
    ["a c b", [1, 2, undefined]],
    ["b:2 c:3 a", [2, 3, undefined]],
    ["c a:1 b:2", [1, 2, 3]],
    ["a:1 c b:2 d:9", [1, 2, 3, 9]],
    ["b:0 a:0.5 c", [0, 0.5, undefined]],
    ["z:-3 b a", [-3, 1, undefined]],
    // Two folders can have the same name, which gives them no order.
    ["a a b", [1, undefined, undefined]],
    // The number after the largest safe one is the same number.
    ["z:9007199254740992 b a", [1, 2, undefined]],
  ])("gives %s its order", (text, seqs) => {
    const order = items(text)
    expect(placesFor(order)).toEqual(seqs)
    const placed = order.map(({ name }, i) => ({ name, seq: seqs[i] }))
    expect(placed.toReversed().sort(byPlace)).toEqual(placed)
  })
})

describe("withSeq", () => {
  it("changes only its line in a request", () => {
    const text = "# Mine\nname: A # yes\nmethod: GET\nurl: /a\n"
    const placed = "# Mine\nname: A # yes\nseq: 2\nmethod: GET\nurl: /a\n"
    expect(withSeq("request", text, 2)).toBe(placed)
    expect(withSeq("request", placed, 13)).toBe(
      placed.replace("seq: 2", "seq: 13"),
    )
    expect(withSeq("request", placed)).toBe(text)
    expect(withSeq("request", text)).toBe(text)
    expect(withSeq("request", "name: A\r\nmethod: GET\r\n", 1)).toBe(
      "name: A\r\nseq: 1\r\nmethod: GET\r\n",
    )
  })

  it("keeps the comment of its line", () => {
    const text = "name: A\nseq: 1 # Before cleanup\nmethod: GET\n"
    expect(withSeq("request", text, 2)).toBe(text.replace("1", "2"))
    expect(withSeq("request", text)).toBe(
      "name: A\n# Before cleanup\nmethod: GET\n",
    )
    const folder = "meta:\r\n  name: A\r\n  seq: 1 # Mine\r\n"
    expect(withSeq("folder", folder, 2)).toBe(folder.replace("1", "2"))
    expect(withSeq("folder", folder)).toBe("meta:\r\n  name: A\r\n  # Mine\r\n")
  })

  it("changes only its line in a folder", () => {
    expect(withSeq("folder", "", 1)).toBe("meta:\n  seq: 1\n")
    expect(withSeq("folder", "meta:\n  seq: 1\n")).toBe("")
    expect(withSeq("folder", "# Mine\ntags:\n  - a\n", 4)).toBe(
      "meta:\n  seq: 4\n# Mine\ntags:\n  - a\n",
    )
    const named = "meta: # Mine\n    name: A\ntags:\n  - a\n"
    const placed = "meta: # Mine\n    name: A\n    seq: 3\ntags:\n  - a\n"
    expect(withSeq("folder", named, 3)).toBe(placed)
    expect(withSeq("folder", placed, 5)).toBe(
      placed.replace("seq: 3", "seq: 5"),
    )
    expect(withSeq("folder", placed)).toBe(named)
    // Written on Windows, without an end of the last line, and with a gap.
    expect(withSeq("folder", "# Mine\r\nmeta:\r\n  name: A\r\n", 2)).toBe(
      "# Mine\r\nmeta:\r\n  name: A\r\n  seq: 2\r\n",
    )
    expect(withSeq("folder", "# Mine\nmeta:\n  name: A", 2)).toBe(
      "# Mine\nmeta:\n  name: A\n  seq: 2\n",
    )
    expect(withSeq("folder", "meta:\n\n  seq: 1\n\n  name: A\n", 2)).toBe(
      "meta:\n\n  seq: 2\n\n  name: A\n",
    )
  })
})
