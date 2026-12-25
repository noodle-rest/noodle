import {
  getVariableSuggestions,
  variableTokenAt,
} from "../../src/variableReference"

/** The variables to suggest at the cursor, or null when there is nothing to complete. */
export function variableMatches(
  text: string,
  cursor: number,
  variables: string[],
) {
  const token = variableTokenAt(text, cursor)
  if (!token) return null
  const names = getVariableSuggestions(variables, token.prefix)
  const complete =
    cursor === token.end && names.includes(text.slice(token.start + 1, cursor))
  return names.length && !complete ? { ...token, names } : null
}
