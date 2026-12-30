import {
  acceptCompletion,
  autocompletion,
  insertCompletionText,
  pickedCompletion,
  startCompletion,
  type CompletionContext,
  type CompletionResult,
  type CompletionSource,
} from "@codemirror/autocomplete"
import { jsonLanguage } from "@codemirror/lang-json"
import { LanguageSupport } from "@codemirror/language"
import { EditorState, Prec, type Extension } from "@codemirror/state"
import {
  Decoration,
  EditorView,
  keymap,
  tooltips,
  ViewPlugin,
} from "@codemirror/view"
import { scanBodyTemplate } from "../../../src/bodyTemplate"
import {
  replaceVariableToken,
  variableCompletionItem,
  type BodyCompletion,
  type VariableCompletionItem,
} from "../../../src/ui/variable-completion/variableCompletion"
import { call, type PathSetting } from "../backend/noodle"
import { callHelp } from "./callHelp"
import { explanation, rowParts, type Row } from "./completionRow"
import { EXAMPLES } from "./examples"
import {
  callAt,
  isGenerated,
  variableMarks,
  variableMatches,
} from "./variableMatches"
import {
  hoverValue,
  valueNode,
  type DefineVariable,
  type ReadVariable,
} from "./variableValues"

/** The part of a text that can have variables, at the same places. */
export type VariablesOf = (text: string) => string
const all: VariablesOf = (text) => text

/** The names for the variable at the cursor. */
export const variableSource =
  (
    variables: string[] = [],
    body?: BodyCompletion,
    readVariable?: ReadVariable,
    part = all,
  ): CompletionSource =>
  ({ state, pos, explicit }: CompletionContext): CompletionResult | null => {
    const text = part(state.doc.toString())
    const found = variableMatches(text, pos, variables, body, explicit)
    if (!found) return null
    const { token, names } = found
    const query = token.prefix.toLowerCase()
    const own = names.filter((name) => !isGenerated(name))
    // One call for the whole list, and only when a row shows.
    let reading: ReturnType<ReadVariable> | undefined
    const read = () =>
      (reading ??= readVariable?.(own).catch(() => ({})) ?? Promise.resolve({}))
    const sections = own.length > 0 && own.length < names.length
    return {
      from: token.start,
      to: token.end,
      filter: false,
      getMatch: ({ label }) => {
        const at = label.toLowerCase().indexOf(query)
        return query ? [at, at + query.length] : []
      },
      options: names.map((name) => {
        const generated = isGenerated(name)
        const item = variableCompletionItem(name, body)
        return {
          label: item.label,
          kind: !generated
            ? "value"
            : name.startsWith("time.")
              ? "time"
              : "random",
          ...(sections && {
            section: {
              name: generated ? "Generated" : "Environment",
              rank: Number(generated !== isGenerated(names[0]!)),
            },
          }),
          info: () =>
            generated ? generatorDetails(name, item) : valueDetails(name, read),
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
        } satisfies Row
      }),
    }
  }

/** Shows the value of the variable under the pointer. */
export const hoverVariables = (
  readVariable: ReadVariable,
  variables?: string[],
  body?: BodyCompletion,
  part = all,
) =>
  hoverValue((text, at) => {
    const mark = variableMarks(part(text), variables, body).find(
      ({ start, end }) => start <= at && at < end,
    )
    if (!mark || mark.generated || mark.missing) return
    const name = text.slice(mark.start + 1, mark.end)
    return { ...mark, read: async () => (await readVariable([name]))[name] }
  })

/** Explains the call of a generator while its arguments are typed. */
export const generatorHelp = (body: BodyCompletion, part = all) =>
  callHelp((text, cursor) => generatorCall(part(text), cursor, body))

/** Typing opens the list by itself; deleting does not. */
export const openOnDelete = (
  isOpen: (text: string, cursor: number) => boolean,
) =>
  EditorView.updateListener.of(({ transactions, state, view }) => {
    if (
      transactions.some((change) => change.isUserEvent("delete")) &&
      isOpen(state.doc.toString(), state.selection.main.head)
    )
      startCompletion(view)
  })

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
  const complete = variableSource(variables, body, readVariable)
  return [
    // Not `override`, which would remove the closing tags of XML.
    EditorState.languageData.of(() => [
      { autocomplete: complete },
      ...(paths ? [{ autocomplete: completePath }] : []),
      ...(other ? [{ autocomplete: other }] : []),
    ]),
    body ? generatorHelp(body) : [],
    completionList(parent),
    readVariable ? hoverVariables(readVariable, variables, body) : [],
    openOnDelete(
      (text, cursor) =>
        (!!paths && !!text && isPath(text)) ||
        !!variableMatches(text, cursor, variables, body),
    ),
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
    addToOptions: rowParts,
  }),
  tooltips({ parent }),
  Prec.highest(keymap.of([{ key: "Tab", run: acceptCompletion }])),
]

/** An absolute path or `@/` stays; other text is a name in the home folder. A `$` is a variable. */
const isPath = (value: string) => !/^[$.]/.test(value)

/** Completes a path with the files and folders of the computer. */
const pathSource =
  (setting?: PathSetting): CompletionSource =>
  ({ state, pos, explicit }) => {
    const typed = state.doc.toString()
    // In a setting, a `$` or a dot at the start is part of a name.
    if ((!setting && !isPath(typed)) || (!typed && !explicit)) return null
    return pathCompletions(
      typed,
      pos,
      /^(@|\/|[a-z]:[\\/])/i.test(typed) ? typed : `@/${typed}`,
      { setting },
    )
  }
const completePath = pathSource()
export const settingPaths: Record<PathSetting, CompletionSource> = {
  file: pathSource("file"),
  folder: pathSource("folder"),
}

/** Completes the path of a script with the files of the collection. */
export const completeScriptPath =
  (dir: string): CompletionSource =>
  ({ state, pos, explicit }) => {
    const typed = state.doc.toString()
    if (!typed && !explicit) return null
    return pathCompletions(typed, pos, typed.replace(/^\.?\/?/, "./"), {
      dir,
    })
  }

/** The files and folders for a path, in place of the typed text. */
export async function pathCompletions(
  typed: string,
  pos: number,
  value: string,
  options: { dir?: string; setting?: PathSetting },
  /** Where the typed text starts. */
  start = 0,
  /** How the file writes a path. */
  write = (path: string) => path,
): Promise<CompletionResult | null> {
  const items = await call("paths", { value, ...options }).catch(() => [])
  const query = value.slice(Math.max(1, value.lastIndexOf("/") + 1))
  return {
    // The list goes here. At the start of a long path, it would be out of view.
    from: Math.min(pos, start + typed.lastIndexOf("/") + 1),
    to: start + typed.length,
    filter: false,
    getMatch: ({ label }) => {
      const at = label.toLowerCase().indexOf(query.toLowerCase())
      return query && at >= 0 ? [at, at + query.length] : []
    },
    options: items.map(({ name, type, value }): Row => ({
      label: type === "directory" ? `${name}/` : name,
      kind: type,
      apply: (view, completion) => {
        const text = write(value)
        // The path goes on in a folder, so before the quote that closes it.
        const isOpen = type === "directory" && text.endsWith('"')
        view.dispatch({
          ...insertCompletionText(
            view.state,
            text,
            start,
            start + typed.length,
          ),
          ...(isOpen && {
            selection: { anchor: start + text.length - 1 },
          }),
          annotations: pickedCompletion.of(completion),
        })
      },
    })),
  }
}

const parameterNames = ({ signature = "" }: VariableCompletionItem) =>
  // The names in "format(value: number | string, pattern: string): string".
  [...signature.replace(/\{.*?\}/g, "").matchAll(/[(,] ?(\w+\??):/g)].map(
    ([, name]) => name!,
  )

function generatorCall(text: string, cursor: number, body: BodyCompletion) {
  const found = callAt(text, cursor, body)
  if (!found) return null
  const item = variableCompletionItem(found.name, body)
  const { label, params, example } = item
  return {
    ...found,
    name: label,
    parameters: parameterNames(item),
    params,
    example,
  }
}

function generatorDetails(name: string, item: VariableCompletionItem) {
  const { label, description, params, example } = item
  const parameters = parameterNames(item)
  return explanation({
    name: label,
    parameters: parameters.length ? parameters : undefined,
    description,
    params,
    sample: EXAMPLES[name],
    // It helps only when it has more than the name.
    example: example === label ? undefined : example,
  })
}

async function valueDetails(
  name: string,
  read: () => ReturnType<ReadVariable>,
) {
  const dom = explanation({ name: `$${name}` })
  const found = (await read())[name]
  if (found) dom.append(valueNode(found))
  return dom
}

export const variableMark = (
  className: string,
  missing?: boolean,
  /** That of a variable, which can get its value here. */
  name?: string,
) =>
  Decoration.mark({
    class: missing ? `${className} missing` : className,
    ...(missing && {
      attributes: {
        "data-tip": "Not defined or not valid",
        ...(name && { "data-missing": name }),
      },
    }),
  })

const DEFINE_KEY = "Alt-Enter"
/** Gives a variable without a value one where it is missing: with a click, or its key at the cursor. */
export const defineMissing = ({
  open,
  atCursor,
}: DefineVariable): Extension => {
  const markAtCursor = (view: EditorView) => {
    const { head, empty } = view.state.selection.main
    const marks =
      view.contentDOM.querySelectorAll<HTMLElement>("[data-missing]")
    if (!empty) return
    return [...marks].find((mark) => {
      const from = view.posAtDOM(mark)
      return from <= head && head <= from + mark.dataset.missing!.length + 1
    })
  }
  const define = (mark?: HTMLElement | null) => {
    if (mark) open(mark.dataset.missing!, mark.getBoundingClientRect())
    return !!mark
  }
  return [
    Prec.high(
      keymap.of([
        { key: DEFINE_KEY, run: (view) => define(markAtCursor(view)) },
      ]),
    ),
    EditorView.domEventHandlers({
      click: ({ target }, { state }) =>
        state.selection.main.empty &&
        define((target as Element).closest<HTMLElement>("[data-missing]")),
    }),
    // For the footer.
    EditorView.updateListener.of(({ view }) => {
      if (view.hasFocus) atCursor(markAtCursor(view)?.dataset.missing)
    }),
    EditorView.domEventHandlers({ blur: () => atCursor(undefined) }),
    ViewPlugin.define(() => ({ destroy: () => atCursor(undefined) })),
  ]
}

/** Shows the variables of a text as badges. */
export const markVariables = (
  variables?: string[],
  body?: BodyCompletion,
  part = all,
) =>
  EditorView.decorations.compute(["doc"], (state) =>
    Decoration.set(
      variableMarks(part(state.doc.toString()), variables, body).map(
        ({ start, end, generated, missing }) =>
          variableMark(
            generated ? "part-variable generated" : "part-variable",
            missing,
            generated ? undefined : state.sliceDoc(start + 1, end),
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
