import { describe, expect, test } from "bun:test"
import { THEMES } from "../../src/ui/theme-data"
import { COLOR_NAMES, contrast, desktopTheme, mix } from "./theme"

/** How different two colors look: their distance in Oklab, times 100. */
function difference(a: string, b: string) {
  const oklab = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((at) => {
      const c = parseInt(hex.slice(at, at + 2), 16) / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }) as [number, number, number]
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ]
  }
  const other = oklab(b)
  return 100 * Math.hypot(...oklab(a).map((value, i) => value - other[i]!))
}

describe.each(THEMES.map((theme) => [theme.name, theme] as const))(
  "%s",
  (_, original) => {
    const theme = desktopTheme(original)

    test("has readable text on every surface", () => {
      expect(contrast(theme.text, theme.background)).toBeGreaterThanOrEqual(7)
      const selected = mix(theme.text, theme.background, 0.1)
      for (const name of [...COLOR_NAMES, "textMuted"] as const)
        expect(contrast(theme[name], selected), name).toBeGreaterThanOrEqual(
          4.5,
        )
    })

    test.each([
      // Methods and statuses.
      ["success", "warning"],
      ["success", "info"],
      ["success", "error"],
      ["warning", "info"],
      ["warning", "error"],
      ["info", "error"],
      // Save and Delete; a known and a missing variable.
      ["primary", "error"],
      // A string or $random, and a missing variable.
      ["accent", "error"],
      // A key and a string.
      ["secondary", "accent"],
    ] as const)("tells %s from %s", (a, b) => {
      expect(difference(theme[a], theme[b])).toBeGreaterThan(7)
    })
  },
)
