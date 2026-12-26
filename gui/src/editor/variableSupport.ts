import {
  acceptCompletion,
  autocompletion,
  pickedCompletion,
  startCompletion,
  type CompletionContext,
  type CompletionResult,
  type CompletionSource,
} from "@codemirror/autocomplete"
import { jsonLanguage } from "@codemirror/lang-json"
import { LanguageSupport } from "@codemirror/language"
import { EditorState, Prec, type Extension } from "@codemirror/state"
import { Decoration, EditorView, keymap, tooltips } from "@codemirror/view"
import { scanBodyTemplate } from "../../../src/bodyTemplate"
import {
  replaceVariableToken,
  variableCompletionItem,
  type BodyCompletion,
} from "../../../src/ui/variable-completion/variableCompletion"
import { call } from "../backend/noodle"
import { variableMarks, variableMatches } from "./variableMatches"
import { hoverValue, valueNode, type ReadVariable } from "./variableValues"

/** Completes variables, and in bodies also `$random` and `$time`, by the rules of the TUI. */
export function completeVariables(
  variables: string[] = [],
  body?: BodyCompletion,
  paths?: boolean,
  /** Where the list goes: a modal hides everything outside it. */
  parent: HTMLElement = document.body,
  readVariable?: ReadVariable,
  /** Completes something else than a variable. */
  other?: CompletionSource,
): Extension {
  const complete = ({
    state,
    pos,
    explicit,
  }: CompletionContext): CompletionResult | null => {
    const text = state.doc.toString()
    const found = variableMatches(text, pos, variables, body, explicit)
    if (!found) return null
    const { token, names } = found
    const query = token.prefix.toLowerCase()
    return {
      from: token.start,
      to: token.end,
      filter: false,
      getMatch: ({ label }) => {
        const at = label.toLowerCase().indexOf(query)
        return query ? [at, at + query.length] : []
      },
      options: names.map((name) => {
        const item = variableCompletionItem(name, body)
        return {
          label: item.label,
          info:
            "signature" in item
              ? () => details(item)
              : readVariable && variables.includes(name)
                ? () => readVariable(name).then(valueNode, () => null)
                : undefined,
          apply: (view, completion, from, to) => {
            const next = replaceVariableToken(text, token, name, body)
            view.dispatch({
              changes: {
                from,
                to,
                insert: next.value.slice(
                  from,
                  next.value.length - (text.length - to),
                ),
              },
              selection: { anchor: next.cursorOffset },
              annotations: pickedCompletion.of(completion),
              userEvent: "input.complete",
              scrollIntoView: true,
            })
          },
        }
      }),
    }
  }
  return [
    // Not `override`, which would remove the closing tags of XML.
    EditorState.languageData.of(() => [
      { autocomplete: complete },
      ...(paths ? [{ autocomplete: completePath }] : []),
      ...(other ? [{ autocomplete: other }] : []),
    ]),
    completionList(parent),
    readVariable
      ? hoverValue((text, at) => {
          const mark = variableMarks(text, variables, body).find(
            ({ start, end }) => start <= at && at < end,
          )
          if (!mark || mark.generated || mark.missing) return
          const name = text.slice(mark.start + 1, mark.end)
          return { ...mark, read: () => readVariable(name) }
        })
      : [],
    // Typing opens the list by itself; deleting does not.
    EditorView.updateListener.of(({ transactions, state, view }) => {
      if (
        transactions.some((change) => change.isUserEvent("delete")) &&
        ((paths && state.doc.toString().startsWith("@")) ||
          variableMatches(
            state.doc.toString(),
            state.selection.main.head,
            variables,
            body,
          ))
      )
        startCompletion(view)
    }),
  ]
}

/** The look and the keys of every list of completions. */
export const completionList = (parent: HTMLElement): Extension => [
  autocompletion({
    icons: false,
    interactionDelay: 0,
    activateOnTypingDelay: 0,
    activateOnCompletion: ({ label }) => /[./]$/.test(label),
    tooltipClass: () => "completions",
  }),
  tooltips({ parent }),
  Prec.highest(keymap.of([{ key: "Tab", run: acceptCompletion }])),
]

/** Completes an `@/` path with the files and folders of the home folder. */
const completePath: CompletionSource = ({ state }) => {
  const value = state.doc.toString()
  return value.startsWith("@") ? pathCompletions(value, value) : null
}

/** Completes the path of a script with the files of the collection. */
export const completeScriptPath =
  (dir: string): CompletionSource =>
  ({ state, explicit }) => {
    const typed = state.doc.toString()
    if (!typed && !explicit) return null
    return pathCompletions(typed, typed.replace(/^\.?\/?/, "./"), dir)
  }

/** The files and folders for a path, in place of the typed text. */
async function pathCompletions(
  typed: string,
  value: string,
  dir?: string,
): Promise<CompletionResult | null> {
  const items = await call("paths", { value, dir }).catch(() => [])
  const query = value.slice(Math.max(1, value.lastIndexOf("/") + 1))
  return {
    from: 0,
    to: typed.length,
    filter: false,
    getMatch: ({ label }) => {
      const at = label.toLowerCase().indexOf(query.toLowerCase())
      return query && at >= 0 ? [at, at + query.length] : []
    },
    options: items.map(({ name, type, value }) => ({
      label: type === "directory" ? `${name}/` : name,
      apply: value,
    })),
  }
}

function details(item: {
  description?: string
  signature?: string
  example?: string
}) {
  const dom = document.createElement("div")
  for (const text of [
    item.description,
    item.signature,
    item.example && `Example: ${item.example}`,
  ]) {
    if (!text) continue
    const line = document.createElement("p")
    line.textContent = text
    dom.append(line)
  }
  return dom
}

export const variableMark = (className: string, missing?: boolean) =>
  Decoration.mark({
    class: missing ? `${className} missing` : className,
    ...(missing && { attributes: { title: "Not defined or not valid" } }),
  })

/** Shows the variables of a text as badges. */
export const markVariables = (variables?: string[], body?: BodyCompletion) =>
  EditorView.decorations.compute(["doc"], (state) =>
    Decoration.set(
      variableMarks(state.doc.toString(), variables, body).map(
        ({ start, end, generated, missing }) =>
          variableMark(
            generated ? "part-variable generated" : "part-variable",
            missing,
          ).range(start, end),
      ),
    ),
  )

/** JSON whose bare variables count as values, so that the text after them keeps its colors. */
export const templateJson = new LanguageSupport(
  jsonLanguage.configure({
    // Without reuse of earlier parses: a quote can change what a later token is.
    wrap: (_parse, input, _fragments, ranges) =>
      jsonLanguage.parser.startParse(
        maskValues(input.read(0, input.length)),
        [],
        ranges,
      ),
  }),
)

function maskValues(source: string) {
  let masked = ""
  for (const token of scanBodyTemplate(source, true)) {
    if (token.insideString || token.kind === "escape") continue
    // An unfinished call reaches to the end of the text.
    const end = "error" in token && token.error ? token.nameEnd : token.end
    masked +=
      source.slice(masked.length, token.start) + "1".repeat(end - token.start)
  }
  return masked + source.slice(masked.length)
}
