import { VALID_COLORS } from "../../../src/env/constants"

/** The color comes from a file, so only a theme color name may enter the style. */
export const colorOf = (color = "") =>
  VALID_COLORS.has(color) ? `var(--${color})` : "var(--muted)"

export const COLORS = ["", ...VALID_COLORS].map((color) => ({
  id: color,
  label: color || "No color",
  dot: colorOf(color),
}))
