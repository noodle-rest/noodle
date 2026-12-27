import { expect, it } from "bun:test"
import { formatBody, formatXml } from "./formatBody"

const xml = { "Content-Type": "application/xml; charset=utf-8" }

it("puts every element that holds others on its own lines", () => {
  expect(
    formatXml(
      `<?xml version="1.0"?><!DOCTYPE a><a x="1 > 0"><b>text</b><c/><!-- note --><d></d>\n\n\n<e><f y='"'/></e></a>`,
    ),
  ).toBe(`<?xml version="1.0"?>
<!DOCTYPE a>
<a x="1 > 0">
  <b>text</b>
  <c/>
  <!-- note -->
  <d></d>
  <e>
    <f y='"'/>
  </e>
</a>`)
})

it("keeps space that is part of a text", () => {
  for (const kept of [
    "<p>Hi <b>you</b> <i>there</i></p>",
    "<p>  </p>",
    "<p>\u00a0<b/></p>",
    "<p><![CDATA[ <a> ]]> <b/></p>",
    '<p xml:space="preserve"> <b/> </p>',
  ])
    expect(formatXml(`<a>${kept}</a>`)).toBe(`<a>\n  ${kept}\n</a>`)
})

it("leaves invalid XML as it is, without taking long", () => {
  const start = performance.now()
  for (const text of [
    "<a><b></a></b>",
    "<a>",
    "</a>",
    "text",
    "<a/> text",
    "<a/><b/>",
    "<a><b/></a><c></c>",
    "<a",
    '<a b="',
    "<!--".repeat(1_000_000),
    '<"'.repeat(1_000_000),
    `<a ${"'\"".repeat(1_000_000)}`,
    `<a>${"<a".repeat(1_000_000)}`,
    `${"<a>".repeat(500_000)}<b/>${"</a>".repeat(500_000)}`,
  ])
    expect(formatXml(text) === text).toBe(true)
  expect(performance.now() - start).toBeLessThan(5000)
})

it("formats only what changes, and only JSON and XML", () => {
  expect(formatBody('{"a":1.0,"b":[]}', {})).toBe(
    '{\n  "a": 1.0,\n  "b": []\n}',
  )
  expect(formatBody("<a><b/></a>", xml)).toBe("<a>\n  <b/>\n</a>")
  expect(formatBody('{\n  "a": 1\n}\n', {})).toBeUndefined()
  expect(formatBody("<a/>\n", xml)).toBeUndefined()
  expect(formatBody('{"a":', {})).toBeUndefined()
  expect(formatBody("<a><b/></a>", {})).toBeUndefined()
  const deep = `${"[".repeat(1000)}${"1,".repeat(10_000)}1${"]".repeat(1000)}`
  expect(formatBody(deep, {})).toBeUndefined()
  // Brackets in a text are not levels.
  const brackets = JSON.stringify({ a: '["'.repeat(10_000), b: [1] })
  expect(formatBody(brackets, {})).toBe(
    JSON.stringify(JSON.parse(brackets), null, 2),
  )
  expect(formatBody(`[${"1,".repeat(3_000_000)}1]`, {})).toBeUndefined()
})
