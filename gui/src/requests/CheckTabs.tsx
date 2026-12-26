import { useMemo, useRef } from "react"
import { createResponseExpressionCompleter } from "../../../src/response"
import type { Request, ResponseAssertion } from "../../../src/schema"
import type { SendResult } from "../backend/noodle"
import { optionsOf } from "../components/controls"
import type { Row } from "../components/rows"
import { RowsEditor } from "../components/RowsEditor"
import { RELATIONS } from "../response/Results"
import {
  assertionProblem,
  assertionsToRows,
  captureProblem,
  capturesToRows,
  completeExpression,
  hasValue,
  rowsToAssertions,
  rowsToCaptures,
} from "./checks"
import type { Edit } from "./RequestPane"

interface Props {
  request: Request
  edit: Edit
  /** The last one, whose headers and fields complete the expressions. */
  response?: SendResult["response"]
}

const useExpressions = (response: Props["response"]) =>
  useMemo(
    () => completeExpression(createResponseExpressionCompleter(response)),
    [response],
  )

const ASSERTION = {
  labels: { name: "Response expression", value: "Expected value" },
  choices: { label: "Operator", options: optionsOf(RELATIONS), hasValue },
}

export function AssertTab({
  request,
  edit,
  response,
  variables,
}: Props & { variables?: string[] }) {
  const name = useExpressions(response)
  // As they were typed: a parsed value can look different, like 1000 for 1e3.
  const typed = useRef<{ rows: Row[]; assertions?: ResponseAssertion[] }>(null)
  const { assertions } = request
  return (
    <RowsEditor
      {...ASSERTION}
      nouns="assertion"
      variables={variables}
      complete={{ name }}
      problem={assertionProblem}
      rows={
        typed.current?.assertions === assertions && typed.current
          ? typed.current.rows
          : assertionsToRows(assertions)
      }
      onChange={(rows) => {
        typed.current = { rows, assertions: rowsToAssertions(rows) }
        edit({ assertions: typed.current.assertions })
      }}
    />
  )
}

const CAPTURE = {
  labels: { name: "Variable", value: "Response expression" },
  choices: {
    label: "Keep in",
    options: optionsOf({
      transient: "Run only",
      secret: "Secret",
      environment: "Environment",
    }),
    last: true,
  },
}

export function CaptureTab({ request, edit, response }: Props) {
  const value = useExpressions(response)
  return (
    <RowsEditor
      {...CAPTURE}
      nouns="capture"
      uniqueNames
      complete={{ value }}
      problem={captureProblem}
      rows={capturesToRows(request.captures)}
      onChange={(rows) => edit({ captures: rowsToCaptures(rows) })}
    />
  )
}
