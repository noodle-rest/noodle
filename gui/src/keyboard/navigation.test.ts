import { expect, it } from "bun:test"
import { ENVIRONMENT_JUMPS } from "../environments/EnvironmentEditor"
import {
  FOLDER_JUMPS,
  FOLDER_TAB_KINDS,
  FOLDER_TABS,
} from "../folders/FolderPane"
import {
  REQUEST_JUMPS,
  REQUEST_TAB_KINDS,
  REQUEST_TABS,
} from "../requests/RequestPane"
import { RESPONSE_JUMPS } from "../response/ResponsePane"

// Not a plain import: its terminal elements do not pass the types of this app.
const {
  FOLDER_TAB_HINTS,
  getAvailableTargets,
  REQUEST_TAB_HINTS,
  RESPONSE_TAB_HINTS,
} = await import(String("../../../src/ui/useJumpMode"))

it("jumps with the letters of the terminal app", () => {
  for (const tab of REQUEST_TABS)
    expect(REQUEST_JUMPS[tab]).toBe(REQUEST_TAB_HINTS[REQUEST_TAB_KINDS[tab]])
  for (const tab of FOLDER_TABS)
    expect(FOLDER_JUMPS[tab]).toBe(FOLDER_TAB_HINTS[FOLDER_TAB_KINDS[tab]])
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
