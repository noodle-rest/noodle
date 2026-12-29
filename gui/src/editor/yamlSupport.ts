import {
  insertCompletionText,
  pickedCompletion,
  startCompletion,
  type CompletionResult,
  type CompletionSource,
} from "@codemirror/autocomplete"
import { EditorState, type Extension } from "@codemirror/state"
import type { EditorView } from "@codemirror/view"
import type { ResponseExpressionCompleter } from "../../../src/response"
import { YAML_FIELDS, type YamlField } from "../../../src/ui/editor/yamlFields"
import type { YamlFileKind } from "../../../src/ui/editor/yamlValidation"
import { expressionMatches } from "../requests/checks"
import { explanation, type Row } from "./completionRow"
import { variableMatches } from "./variableMatches"
import {
  completionList,
  generatorHelp,
  hoverVariables,
  markVariables,
  openOnDelete,
  pathCompletions,
  variableSource,
} from "./variableSupport"
import type { ReadVariable } from "./variableValues"
import {
  fieldsAt,
  variableText,
  writtenPath,
  yamlPlace,
  yamlValue,
  type YamlPlace,
} from "./yamlPlace"

interface YamlContext {
  dir: string
  /** Names in the active environment, when they are known. */
  variables?: string[]
  readVariable?: ReadVariable
  /** Completes the expressions with what the last response had. */
  expressions: ResponseExpressionCompleter
}

/** Completes the fields, values, and variables of the YAML of a request or folder. */
export function yamlSupport(
  kind: YamlFileKind,
  { dir, variables, readVariable, expressions }: YamlContext,
): Extension {
  const root = YAML_FIELDS[kind]
  const names = (text: string) => variableText(text, root, "names")
  const generated = (text: string) => variableText(text, root, "generated")
  const data = [
    completeFields(kind, dir, expressions),
    variableSource(variables, undefined, readVariable, names),
    variableSource(variables, "text", readVariable, generated),
  ].map((autocomplete) => ({ autocomplete }))
  return [
    EditorState.languageData.of(() => data),
    markVariables(variables, undefined, names),
    markVariables(variables, "text", generated),
    generatorHelp("text", generated),
    readVariable
      ? [
          hoverVariables(readVariable, variables, undefined, names),
          hoverVariables(readVariable, variables, "text", generated),
        ]
      : [],
    completionList(document.body),
    openOnDelete(
      (text, cursor) =>
        !!variableMatches(names(text), cursor, variables ?? []) ||
        !!variableMatches(generated(text), cursor, variables ?? [], "text"),
    ),
  ]
}

const completeFields =
  (
    kind: YamlFileKind,
    dir: string,
    expressions: ResponseExpressionCompleter,
  ): CompletionSource =>
  ({ state, pos, explicit }) => {
    const text = state.doc.toString()
    const place = yamlPlace(text, pos)
    if (!place) return null
    const fields = fieldsAt(YAML_FIELDS[kind], place)
    const after = text.slice(pos).split("\n", 1)[0]!
    if (place.field === undefined) {
      if (!fields || (!place.typed && !explicit)) return null
      return completeNames(fields, place, after)
    }
    const field = fields?.[place.field]
    if (!field || place.typed.startsWith("$")) return null
    const { from, typed, beside } = place
    const { quote, written, value } = yamlValue(text, place)
    if (field.values) {
      const isBoolean = field.values.includes("true")
      // Enter ends the line of a finished value.
      if (!explicit && field.values.includes(typed)) return null
      return {
        from,
        to: pos + /^[\w-]*/.exec(after)![0].length,
        options: field.values.map((value, index) => ({
          label: value,
          kind: "value",
          boost: -index,
          info: () => explanation({ name: value, description: field.text }),
          // In quotes, it would be a text.
          ...(quote && isBoolean && { apply: withoutQuotes(written) }),
        })) satisfies Row[],
      }
    }
    if (!typed && !explicit) return null
    const write = (path: string) => writtenPath(path, quote)
    if (field.is === "expression")
      return expressionMatches(expressions, written, explicit, from)
    if (field.is === "script")
      // Other text is code.
      return typed.startsWith(".")
        ? pathCompletions(
            written,
            pos,
            value.replace(/^\.?\/?/, "./"),
            { dir },
            from,
            write,
          )
        : null
    return field.is === "path" ||
      (field.isFileWhen && beside.get(field.isFileWhen) === "file")
      ? pathCompletions(
          written,
          pos,
          /^(@|\/|[a-z]:[\\/])/i.test(value) ? value : `@/${value}`,
          {},
          from,
          write,
        )
      : null
  }

/** Puts the value in the place of the text and its quotes. */
const withoutQuotes =
  (written: string): Exclude<Row["apply"], string | undefined> =>
  (view, completion, from) => {
    const end = from + written.length
    const closes = /["']/.test(view.state.sliceDoc(end, end + 1))
    view.dispatch({
      ...insertCompletionText(
        view.state,
        completion.label,
        from - 1,
        end + (closes ? 1 : 0),
      ),
      annotations: pickedCompletion.of(completion),
    })
  }

function completeNames(
  fields: Record<string, YamlField>,
  { from, typed, beside }: YamlPlace,
  after: string,
): CompletionResult {
  const rest = /^[\w-]*/.exec(after)![0]
  const hasColon = /^\s*:/.test(after.slice(rest.length))
  return {
    from,
    to: from + typed.length + rest.length,
    options: Object.entries(fields)
      .filter(([name]) => name === typed + rest || !beside.has(name))
      .map(([name, field], index) => ({
        label: name,
        kind: "field",
        boost: -index,
        info: () => explanation({ name, description: field.text }),
        apply: (view, completion, from, to) => {
          view.dispatch({
            ...insertCompletionText(
              view.state,
              hasColon ? name : name + opening(view, from, field),
              from,
              to,
            ),
            annotations: pickedCompletion.of(completion),
          })
          // What can follow, unless it is a text of its own.
          if (!hasColon && (field.values || inner(field))) startCompletion(view)
        },
      })) satisfies Row[],
  }
}

/** Whether the names of the next line are known. */
const inner = ({ fields, byType, list }: YamlField) =>
  fields || byType || typeof list === "object"

/** What comes after the name of a field, up to where its value is typed. */
function opening(view: EditorView, from: number, field: YamlField) {
  const { list, entries } = field
  if (!list && !entries && !inner(field)) return ": "
  // From the name, which can be after the dash of a list.
  const column = from - view.state.doc.lineAt(from).from
  return `:\n${" ".repeat(column + 2)}${list ? "- " : ""}`
}
