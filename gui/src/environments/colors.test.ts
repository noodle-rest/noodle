import { expect, it } from "bun:test"
import { THEMES } from "../../../src/ui/theme-data"
import { LIGHT_THEMES } from "../lightThemes"
import { colorOptions, hueName } from "./colors"

const namesIn = (palette: object) =>
  Object.fromEntries(
    colorOptions((name) => (palette as Record<string, string>)[name] ?? "").map(
      ({ id, label }) => [id, label],
    ),
  )
const dark = (name: string) =>
  namesIn(THEMES.find((theme) => theme.name === name)!)

it("names a color as it looks in the theme", () => {
  expect(dark("noodle")).toMatchObject({
    "": "No color",
    primary: "Purple",
    secondary: "Pink",
    error: "Red",
    warning: "Yellow",
    success: "Green",
    info: "Blue",
    textMuted: "Muted text",
  })
  expect(dark("rosepine").success).toBe("Blue")
  expect(namesIn(LIGHT_THEMES.noodle!).error).toBe("Red")
  expect(hueName("#888888")).toBe("Gray")
})

it("gives every color of every theme its own name", () => {
  for (const palette of [
    ...THEMES.filter(({ name }) => name !== "system"),
    ...Object.values(LIGHT_THEMES),
  ]) {
    const labels = Object.values(namesIn(palette))
    expect(new Set(labels).size).toBe(labels.length)
  }
})
