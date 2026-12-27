import { forceParsing, syntaxTreeAvailable } from "@codemirror/language"
import { ViewPlugin } from "@codemirror/view"

/** Short, so that scrolling stays smooth. */
const SLICE_MS = 15

/**
 * Reads all of a large text, in slices. By itself, the editor stops soon after
 * what is in view, and cannot fold what ends later, such as the first line.
 * Only for a text with a language, and not for one that is edited, where it
 * would make typing slower.
 */
export const readToEnd = ViewPlugin.define((view) => {
  let timer: ReturnType<typeof setTimeout> | undefined
  const schedule = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (syntaxTreeAvailable(view.state)) return
      forceParsing(view, view.state.doc.length, SLICE_MS)
      schedule()
    }, SLICE_MS)
  }
  schedule()
  return {
    // Another response, or the raw text of this one.
    update: ({ docChanged }) => {
      if (docChanged) schedule()
    },
    destroy: () => clearTimeout(timer),
  }
})
