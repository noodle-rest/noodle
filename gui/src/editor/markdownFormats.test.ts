import { markdown, markdownLanguage } from "@codemirror/lang-markdown"
import { EditorSelection, EditorState } from "@codemirror/state"
import { expect, test } from "bun:test"
import { FORMATS, type Format } from "./markdownFormats"

/** The text after a format. ¦ is the cursor, and ‹ and › are the ends of the selection. */
function format(name: Format, marked: string) {
  const cursor = marked.indexOf("¦")
  const from = cursor < 0 ? marked.indexOf("‹") : cursor
  const to = cursor < 0 ? marked.indexOf("›") - 1 : cursor
  const state = EditorState.create({
    doc: marked.replace(/[¦‹›]/g, ""),
    selection: EditorSelection.single(from, to),
    extensions: markdown({ base: markdownLanguage }),
  })
  const { state: after } = state.update(FORMATS[name](state))
  const text = after.doc.toString()
  const { from: start, to: end, empty } = after.selection.main
  return empty
    ? `${text.slice(0, start)}¦${text.slice(start)}`
    : `${text.slice(0, start)}‹${text.slice(start, end)}›${text.slice(end)}`
}

test.each<[Format, string, string]>([
  // A word at the cursor, a selection, and nothing.
  ["bold", "one t¦wo", "one **t¦wo**"],
  ["bold", "‹one two›", "**‹one two›**"],
  ["bold", "one ¦", "one **¦**"],
  ["italic", "‹one› two", "*‹one›* two"],
  ["strike", "‹one›", "~~‹one›~~"],
  ["code", "‹one›", "`‹one›`"],
  // Spaces at the ends stay outside, where the signs work.
  ["bold", "a‹ one ›b", "a‹ **one** ›b"],
  // Each line has its own signs, after the start of the line.
  ["bold", "‹- a\n\n- b›", "‹- **a**\n\n- **b›**"],
  // The same button removes them.
  ["bold", "**o¦ne**", "o¦ne"],
  ["bold", "**‹one›**", "‹one›"],
  ["bold", "‹- **a**\n\n- **b›**", "‹- a\n\n- b›"],
  ["bold", "‹**a**\nb›", "‹**a**\n**b›**"],
  ["bold", "one **¦**", "one ¦"],
  ["italic", "one **¦**", "one ***¦***"],
  ["bold", "‹**one**›", "‹one›"],
  ["italic", "***o¦ne***", "**o¦ne**"],
  ["code", "a `o¦ne`", "a o¦ne"],
  ["code", "‹one\ntwo›", "```\n‹one\ntwo›\n```"],
  ["code", "a\n```js\no¦ne\n```\nb", "a\no¦ne\nb"],
  ["code", "```\n¦\n```", "¦"],
  // More backticks than the text has.
  ["code", "‹a`b›", "``‹a`b›``"],
  ["code", "``‹a`b›``", "‹a`b›"],
  ["code", "‹`a`b›", "`` ‹`a`b› ``"],
  ["code", "`` ‹`a`b› ``", "‹`a`b›"],
  ["code", "‹a\n```\nb›", "````\n‹a\n```\nb›\n````"],
  // The next line is not selected.
  ["bullets", "‹one\n›two", "- ‹one\n›two"],
  ["quote", "‹one\n›two", "> ‹one\n›two"],
  ["bold", "‹one\n›two", "**‹one**\n›two"],
  ["code", "‹one\n›two", "`‹one`\n›two"],
  ["code", "‹one\ntwo\n›three", "```\n‹one\ntwo\n```\n›three"],
  ["code", "- ```\n  a¦bc\n  ```", "- a¦bc"],
  ["code", "- ```js\n    a¦\n  b\n  ```\nc", "-   a¦\n  b\nc"],
  ["code", "- ```\n¦  ```", "- ¦"],
  ["code", "> ```\n> a¦\n> ```", "> a¦"],
  ["check", "- [ ] o¦ne", "- [x] o¦ne"],
  ["check", "‹- [x] a\n- [ ] b›", "‹- [x] a\n- [x] b›"],
  ["check", "‹- [x] a\n- [X] b›", "‹- [ ] a\n- [ ] b›"],
  ["check", "o¦ne", "o¦ne"],
  ["check", "1. [ ] o¦ne", "1. [x] o¦ne"],
  ["check", ">   - [ ] o¦ne", ">   - [x] o¦ne"],
  ["check", "```\n- [ ] o¦ne\n```", "```\n- [ ] o¦ne\n```"],
  ["check", "‹- [ ] a\n›- [ ] b", "‹- [x] a\n›- [ ] b"],
  ["link", "‹one› two", "[one](‹url›) two"],
  ["link", "[o¦ne](https://a.b)", "o¦ne"],
  ["heading", "o¦ne", "# o¦ne"],
  ["heading", "# o¦ne", "## o¦ne"],
  ["heading", "### o¦ne", "o¦ne"],
  ["bullets", "¦", "- ¦"],
  ["bullets", "‹one\n\ntwo›", "- ‹one\n\n- two›"],
  ["bullets", "‹- one\n- two›", "‹one\ntwo›"],
  ["numbers", "‹- one\n- two›", "‹1. one\n2. two›"],
  ["tasks", "- o¦ne", "- [ ] o¦ne"],
  ["tasks", "- [x] o¦ne", "o¦ne"],
  ["bullets", "- [x] o¦ne", "- o¦ne"],
  ["quote", "‹one\ntwo›", "> ‹one\n> two›"],
  ["quote", "‹> one\n> two›", "‹one\ntwo›"],
])("%s: %j", (name, before, after) => {
  expect(format(name, before)).toBe(after)
})
