import { describe, expect, it } from "bun:test"
import { VALID_COLORS } from "../../src/env/constants"
import { THEMES } from "../../src/ui/theme-data"
import {
  contrastRatio,
  difference,
  selectedRow,
} from "../../tests/unit/_colors"
import { LIGHT_THEMES } from "./lightThemes"
import { colorsOf } from "./theme"

it("has every theme in light", () => {
  expect(Object.keys(LIGHT_THEMES).sort()).toEqual(
    THEMES.map(({ name }) => name)
      .filter((name) => name !== "system")
      .sort(),
  )
})

it("has every color of an environment in dark and light", () => {
  for (const light of [false, true])
    expect(Object.keys(colorsOf("dracula", light))).toEqual(
      expect.arrayContaining([...VALID_COLORS]),
    )
})

// The dark ones are in tests/unit/theme.test.ts.
describe.each(Object.entries(LIGHT_THEMES))("%s in light", (_, theme) => {
  const { background, text, ...colors } = theme

  it("is light and readable", () => {
    expect(contrastRatio(background, "#ffffff")).toBeLessThan(1.35)
    expect(contrastRatio(text, background)).toBeGreaterThanOrEqual(7)
    for (const surface of [background, selectedRow(theme)])
      for (const [name, color] of Object.entries(colors))
        expect(
          contrastRatio(color, surface),
          `${name} on ${surface}`,
        ).toBeGreaterThanOrEqual(4.5)
  })

  it.each([
    ["success", "warning"],
    ["success", "info"],
    ["success", "error"],
    ["warning", "info"],
    ["warning", "error"],
    ["info", "error"],
    ["primary", "error"],
    ["accent", "error"],
    ["secondary", "accent"],
  ] as const)("tells %s from %s", (a, b) => {
    expect(difference(theme[a], theme[b])).toBeGreaterThan(7)
  })
})
