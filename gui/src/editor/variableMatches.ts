import {
  bodyVariableNames,
  getVariableHighlights,
  getVariableSuggestions,
  getVariableToken,
  type BodyCompletion,
} from "../../../src/ui/variable-completion/variableCompletion"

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
  const names = getVariableSuggestions(
    body ? bodyVariableNames(variables, token.prefix) : variables,
    token.prefix,
  )
  const typed = text.slice(token.start + 1, token.end)
  const complete =
    !asked &&
    cursor === token.end &&
    !typed.endsWith(".") &&
    names.includes(typed)
  return names.length && !complete ? { token, names } : null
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
