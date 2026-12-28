import type {
  CompletionResult,
  CompletionSource,
} from "@codemirror/autocomplete"
import {
  assertionOperatorRequiresValue,
  assertionValueValidationError,
} from "../../../src/assertions"
import {
  parseResponseExpression,
  type ResponseExpressionCompleter,
} from "../../../src/response"
import type {
  AssertionOperator,
  CaptureEntry,
  CapturePersistence,
  ResponseAssertion,
} from "../../../src/schema"
import {
  formatAssertionValue,
  parseAssertionValue,
} from "../../../src/ui/assertionValue"
import { isValidVariableName } from "../../../src/variableReference"
import type { Row } from "../components/rows"

export const hasValue = (choice: string) =>
  assertionOperatorRequiresValue(choice as AssertionOperator)

/** The field has one line, so a text with more shows as a JSON string. */
const valueText = (value: ResponseAssertion["value"]) =>
  value === undefined
    ? ""
    : typeof value === "string" && /[\r\n]/.test(value)
      ? JSON.stringify(value)
      : formatAssertionValue(value)

export const assertionsToRows = (assertions: ResponseAssertion[] = []): Row[] =>
  assertions.map(({ expression, operator, value, enabled = true }) => ({
    name: expression,
    value: valueText(value),
    enabled,
    choice: operator,
  }))

export const rowsToAssertions = (
  rows: Row[],
): ResponseAssertion[] | undefined =>
  rows.length
    ? rows.map(({ name, value, enabled, choice }) => {
        const operator = choice as AssertionOperator
        return {
          expression: name,
          ...(assertionOperatorRequiresValue(operator)
            ? { operator, value: parseAssertionValue(value) }
            : { operator }),
          ...(!enabled && { enabled }),
        }
      })
    : undefined

export const capturesToRows = (
  captures: Record<string, CaptureEntry> = {},
): Row[] =>
  Object.entries(captures).map(([name, { value, enabled, persist }]) => ({
    name,
    value,
    enabled,
    choice: persist ?? "transient",
  }))

export const rowsToCaptures = (
  rows: Row[],
): Record<string, CaptureEntry> | undefined =>
  rows.length
    ? Object.fromEntries(
        rows.map(({ name, value, enabled, choice }) => [
          name,
          {
            value,
            enabled,
            ...(choice !== "transient" && {
              persist: choice as CapturePersistence,
            }),
          },
        ]),
      )
    : undefined

function expressionProblem(expression: string) {
  try {
    parseResponseExpression(expression)
  } catch (error) {
    return (error as Error).message
  }
}

export function assertionProblem({ name, value, choice }: Row) {
  if (!name) return
  const operator = choice as AssertionOperator
  return (
    expressionProblem(name) ??
    (assertionOperatorRequiresValue(operator)
      ? (assertionValueValidationError(
          operator,
          parseAssertionValue(value),
          "Expected value",
        ) ?? undefined)
      : undefined)
  )
}

export function captureProblem({ name, value }: Row) {
  if (!name) return
  return isValidVariableName(name)
    ? expressionProblem(value)
    : `Invalid variable name "${name}"; use letters, numbers, or _`
}

/** What a response expression can become, with what the last response had. */
export function expressionMatches(
  complete: ResponseExpressionCompleter,
  text: string,
  explicit: boolean,
  /** Where the expression starts. */
  from = 0,
): CompletionResult | null {
  if (!text && !explicit) return null
  const found = complete(text)
  // Enter must not change a finished expression into a longer one.
  const finished = found.some(({ value }) => value === text)
  if (finished && !explicit && !text.endsWith(".")) return null
  const options = found.filter(({ value }) => value !== text)
  return {
    from,
    to: from + text.length,
    filter: false,
    getMatch: ({ label }) => {
      const { matchQuery = text } = options.find((it) => it.label === label)!
      const at = label.toLowerCase().indexOf(matchQuery.toLowerCase())
      return matchQuery && at >= 0 ? [at, at + matchQuery.length] : []
    },
    options: options.map(({ label, value }) => ({ label, apply: value })),
  }
}

/** Completes a field that holds only a response expression. */
export const completeExpression =
  (complete: ResponseExpressionCompleter): CompletionSource =>
  ({ state, explicit }) =>
    expressionMatches(complete, state.doc.toString(), explicit)
