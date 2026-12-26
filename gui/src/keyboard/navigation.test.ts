import { expect, it } from "bun:test"
import { ENVIRONMENT_JUMPS } from "../environments/EnvironmentEditor"
import { REQUEST_JUMPS } from "../requests/RequestPane"
import { RESPONSE_JUMPS } from "../response/ResponsePane"

// Not a plain import: its terminal elements do not pass the types of this app.
const { getAvailableTargets, REQUEST_TAB_HINTS, RESPONSE_TAB_HINTS } =
  await import(String("../../../src/ui/useJumpMode"))

it("jumps with the letters of the terminal app", () => {
  const { headers, params, pathParams, body, auth, settings } =
    REQUEST_TAB_HINTS
  expect(Object.values(REQUEST_JUMPS)).toEqual([
    headers,
    params,
    pathParams,
    body,
    auth,
    settings,
  ])
  for (const [tab, letter] of Object.entries(RESPONSE_JUMPS))
    expect(letter).toBe(RESPONSE_TAB_HINTS[tab.toLowerCase()])

  const { name, color, variables } = ENVIRONMENT_JUMPS
  const targets = getAvailableTargets(false, null, false, true)
  expect([name, color, variables].map((key) => targets.get(key).kind)).toEqual([
    "env-name",
    "env-color",
    "env-vars",
  ])
})
