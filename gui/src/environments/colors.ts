import { VALID_COLORS } from "../../../src/env/constants"

/** The color comes from a file, so only a theme color name may enter the style. */
export const colorOf = (color = "") =>
  VALID_COLORS.has(color) ? `var(--${color})` : "var(--muted)"

/** Those that are no color of their own, but a tint of the page or its text. */
const TINTS: Record<string, string> = {
  text: "Text",
  textMuted: "Muted text",
  background: "Background",
  backgroundPanel: "Panel",
  backgroundElement: "Raised panel",
  border: "Border",
  borderActive: "Active border",
  borderSubtle: "Subtle border",
}
/** Where each name ends on the color wheel, in degrees. */
const HUES: [number, string][] = [
  [15, "Red"],
  [42, "Orange"],
  [70, "Yellow"],
  [150, "Green"],
  [190, "Teal"],
  [250, "Blue"],
  [290, "Purple"],
  [340, "Pink"],
  [360, "Red"],
]

/** The name of a color such as "#c7a2fe". */
export function hueName(hex: string) {
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16))
  const max = Math.max(r!, g!, b!)
  const range = max - Math.min(r!, g!, b!)
  if (range < 24) return "Gray"
  const sixth =
    max === r
      ? (g! - b!) / range
      : max === g
        ? 2 + (b! - r!) / range
        : 4 + (r! - g!) / range
  const degrees = (sixth * 60 + 360) % 360
  return HUES.find(([end]) => degrees <= end)![1]
}

const inPage = (color: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(`--${color}`)

/**
 * Named as they look, because each theme has its own: "success" is green in
 * most of them, but blue in Rosé Pine.
 */
export function colorOptions(hexOf = inPage) {
  const seen: Record<string, number> = {}
  const nameOf = (color: string) => {
    const name = hueName(hexOf(color).trim())
    const count = (seen[name] = (seen[name] ?? 0) + 1)
    return count > 1 ? `${name} ${count}` : name
  }
  return ["", ...VALID_COLORS].map((color) => ({
    id: color,
    label: color ? (TINTS[color] ?? nameOf(color)) : "No color",
    dot: colorOf(color),
  }))
}
