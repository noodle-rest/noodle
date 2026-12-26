import { StreamLanguage } from "@codemirror/language"
import { KEYWORDS } from "../../../src/ui/overlays/codeKeywords"

/** The simple highlighting of the terminal app, for every language that it generates. */
const language = (comment: RegExp) =>
  StreamLanguage.define<{ quotes: string }>({
    startState: () => ({ quotes: "" }),
    token(stream, state) {
      const open = !state.quotes && stream.match(/^("""|''')/)
      if (open) state.quotes = (open as RegExpMatchArray)[0]
      if (state.quotes) {
        if (stream.skipTo(state.quotes)) {
          stream.match(state.quotes)
          state.quotes = ""
        } else stream.skipToEnd()
        return "string"
      }
      if (stream.match(/^(["'`])(\\.|(?!\1)[^\\])*\1/)) return "string"
      if (stream.match(comment)) return "comment"
      if (stream.match(/^\d+(\.\d+)?\b/)) return "number"
      // With the rest of a URL, whose "//" is no comment.
      const word = stream.match(/^[A-Za-z_]\w*(:\/\/\S*)?/)
      if (word)
        return KEYWORDS.has((word as RegExpMatchArray)[0]) ? "keyword" : null
      stream.next()
      return null
    },
  })

export const generatedCode = {
  code: language(/^\/\/.*/),
  script: language(/^(#|\/\/).*/),
}
