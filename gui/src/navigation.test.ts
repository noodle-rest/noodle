import { expect, it } from "bun:test"
import { REQUEST_JUMPS } from "./RequestPane"
import { RESPONSE_JUMPS } from "./ResponsePane"

// Not a plain import: its terminal elements do not pass the types of this app.
const { REQUEST_TAB_HINTS, RESPONSE_TAB_HINTS } = await import(
  String("../../src/ui/useJumpMode")
)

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
})
