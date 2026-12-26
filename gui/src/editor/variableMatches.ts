import { scanBodyTemplate } from "../../../src/bodyTemplate"
import {
  bodyVariableNames,
  getVariableHighlights,
  getVariableSuggestions,
  getVariableToken,
  type BodyCompletion,
} from "../../../src/ui/variable-completion/variableCompletion"

/** Whether a name is a generator of a body: variables have no dot. */
export const isGenerated = (name: string) => name.includes(".")

/** The names for a prefix: the kind that starts with it first, and then variables. */
function suggestions(
  variables: string[],
  prefix: string,
  body?: BodyCompletion,
) {
  const bare = (name: string) =>
    name.toLowerCase().replace(/^(random|time)\.(?=.)/, "")
  const starts = (name: string) => bare(name).startsWith(bare(prefix))
  const sorted = (names: string[]) => {
    const found = getVariableSuggestions(names, prefix)
    return [...found.filter(starts), ...found.filter((name) => !starts(name))]
  }
  if (!body) return sorted(variables)
  const all = bodyVariableNames(variables, prefix)
  const generated = sorted([
    ...all.filter(isGenerated),
    // One letter would list most of them.
    ...(prefix.length > 1 && !isGenerated(prefix)
      ? ["random.", "time."]
          .flatMap((group) => bodyVariableNames([], group))
          .filter((name) => bare(name).includes(prefix.toLowerCase()))
      : []),
  ])
  const own = sorted(all.filter((name) => !isGenerated(name)))
  return generated[0] && starts(generated[0]) && !(own[0] && starts(own[0]))
    ? [...generated, ...own]
    : [...own, ...generated]
}

/** What to suggest at the cursor, or null when there is nothing to complete. */
export function variableMatches(
  text: string,
  cursor: number,
  variables: string[],
  body?: BodyCompletion,
  /** Also for a finished name, when a person asks for the list. */
  asked?: boolean,
) {
  const token = getVariableToken(text, cursor, body)
  if (!token) return null
  const names = suggestions(variables, token.prefix, body)
  const typed = text.slice(token.start + 1, token.end)
  const complete =
    !asked &&
    cursor === token.end &&
    !typed.endsWith(".") &&
    names.includes(typed)
  return names.length && !complete ? { token, names } : null
}

/** The call of a generator whose parentheses have the cursor. */
export function callAt(text: string, cursor: number, body: BodyCompletion) {
  for (const token of scanBodyTemplate(text, body === "json")) {
    if (token.kind !== "random" && token.kind !== "time") continue
    if (text[token.nameEnd] !== "(" || cursor <= token.nameEnd) continue
    const typed = text.slice(token.nameEnd + 1, cursor)
    // An unfinished call reaches to the end of the text, so it counts for one line.
    if (token.error ? typed.includes("\n") : cursor >= token.end) continue
    if (token.insideString && cursor > token.end) continue
    return {
      name: text.slice(token.start + 1, token.nameEnd),
      start: token.nameEnd + 1,
      active: commas(
        token.insideString ? typed.replace(/\\(.)/gs, "$1") : typed,
      ),
    }
  }
  return null
}

/** The commas between the arguments, without those inside of one. */
function commas(source: string) {
  let depth = 0
  let count = 0
  for (const [part] of source.matchAll(/"(?:\\.|[^"\\])*"?|[[\]{}(),]/g)) {
    if (part === "," && !depth) count++
    else if ("[{(".includes(part)) depth++
    else if ("]})".includes(part)) depth--
  }
  return count
}

/** The variables and generators in a text. Without a list of variables, only generators can be wrong. */
export function variableMarks(
  text: string,
  variables?: string[],
  body?: BodyCompletion,
) {
  const vars = Object.fromEntries((variables ?? []).map((name) => [name, ""]))
  return getVariableHighlights(text, { name: "", vars }, body).map(
    ({ start, end, exists }) => {
      const generated =
        !!body && /^\$(random|time)\./.test(text.slice(start, end))
      return {
        start,
        end,
        generated,
        missing: !exists && (variables !== undefined || generated),
      }
    },
  )
}
