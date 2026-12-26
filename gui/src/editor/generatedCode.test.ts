import { expect, it } from "bun:test"
import { classHighlighter, highlightTree } from "@lezer/highlight"
import { generatedCode } from "./generatedCode"

const tokens = (language: keyof typeof generatedCode, text: string) => {
  const found: string[] = []
  const tree = generatedCode[language].parser.parse(text)
  highlightTree(tree, classHighlighter, (from, to, name) =>
    found.push(`${name.replace("tok-", "")} ${text.slice(from, to)}`),
  )
  return found
}

it("colors generated code", () => {
  expect(tokens("script", "import x # note\ncurl --url http://a.b/1 'a\\'b'"))
    // The "//" of a URL starts no comment.
    .toEqual(["keyword import", "comment # note", "string 'a\\'b'"])
  expect(tokens("code", "#include 12; // end")).toEqual([
    "number 12",
    "comment // end",
  ])
  expect(tokens("script", 'x = """a\nreturn 1\n""" + 2')).toEqual([
    'string """a',
    "string return 1",
    'string """',
    "number 2",
  ])
})
