import { describe, it, expect } from "bun:test"
import {
  DEFAULT_THEME_INDEX,
  DEFAULT_THEME_NAME,
  THEMES,
  claudeCodeTheme,
  contrastOnPrimary,
  contrastOnSecondary,
  generateSystemTheme,
  noodleTheme,
  palenightTheme,
  systemTheme,
} from "../../src/ui/theme"
import type { Theme } from "../../src/ui/theme-data"
import type { TerminalColors } from "@opentui/core"

function terminalColors(
  background: string | null,
  foreground: string | null,
): TerminalColors {
  return {
    palette: [
      background,
      "#aa0000",
      "#00aa00",
      "#aaaa00",
      "#0000aa",
      "#aa00aa",
      "#00aaaa",
      foreground,
      ...Array(8).fill(null),
    ],
    defaultForeground: foreground,
    defaultBackground: background,
    cursorColor: null,
    mouseForeground: null,
    mouseBackground: null,
    tekForeground: null,
    tekBackground: null,
    highlightBackground: null,
    highlightForeground: null,
  }
}

function contrastRatio(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = hex
      .match(/[0-9a-f]{2}/gi)!
      .map((channel) => parseInt(channel, 16) / 255)
      .map((channel) =>
        channel <= 0.03928
          ? channel / 12.92
          : ((channel + 0.055) / 1.055) ** 2.4,
      )
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
  }
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light! + 0.05) / (dark! + 0.05)
}

describe("THEMES", () => {
  it("has exactly 35 themes", () => {
    expect(THEMES).toHaveLength(35)
  })

  const expected = [
    "aura",
    "ayu",
    "carbonfox",
    "catppuccin",
    "catppuccin-frappe",
    "catppuccin-macchiato",
    "claude-code",
    "cobalt2",
    "cursor",
    "dracula",
    "everforest",
    "flexoki",
    "github",
    "gruvbox",
    "kanagawa",
    "material",
    "matrix",
    "mercury",
    "monokai",
    "nightowl",
    "noodle",
    "nord",
    "onedark",
    "opencode",
    "orng",
    "osaka-jade",
    "palenight",
    "rosepine",
    "solarized",
    "synthwave84",
    "system",
    "tokyonight",
    "vercel",
    "vesper",
    "zenburn",
  ]

  const nth = [
    "first",
    "second",
    "third",
    "fourth",
    "fifth",
    "sixth",
    "seventh",
    "eighth",
    "ninth",
    "tenth",
    "eleventh",
    "twelfth",
    "thirteenth",
    "fourteenth",
    "fifteenth",
    "sixteenth",
    "seventeenth",
    "eighteenth",
    "nineteenth",
    "twentieth",
    "twenty-first",
    "twenty-second",
    "twenty-third",
    "twenty-fourth",
    "twenty-fifth",
    "twenty-sixth",
    "twenty-seventh",
    "twenty-eighth",
    "twenty-ninth",
    "thirtieth",
    "thirty-first",
    "thirty-second",
    "thirty-third",
    "thirty-fourth",
    "thirty-fifth",
  ]
  for (let i = 0; i < expected.length; i++) {
    it(`${nth[i]!} theme is named ${expected[i]}`, () => {
      expect(THEMES[i]!.name).toBe(expected[i])
    })
  }

  it("every theme has all 16 required tokens", () => {
    const requiredKeys = [
      "name",
      "primary",
      "secondary",
      "accent",
      "error",
      "warning",
      "success",
      "info",
      "text",
      "textMuted",
      "background",
      "backgroundPanel",
      "backgroundElement",
      "border",
      "borderActive",
      "borderSubtle",
    ]
    for (const theme of THEMES) {
      for (const key of requiredKeys) {
        expect(theme).toHaveProperty(key)
        expect(typeof (theme as unknown as Record<string, unknown>)[key]).toBe(
          "string",
        )
      }
    }
  })

  it("no duplicate theme names", () => {
    const names = THEMES.map((t) => t.name)
    expect(new Set(names).size).toBe(names.length)
  })

  it("every color value starts with #", () => {
    const skipKeys = new Set(["name"])
    for (const theme of THEMES) {
      for (const [key, value] of Object.entries(theme)) {
        if (skipKeys.has(key)) continue
        expect(value).toMatch(/^#[0-9a-fA-F]{6}$/)
      }
    }
  })

  it("keeps Pale Night's inactive pane borders visible against panel backgrounds", () => {
    expect(palenightTheme.borderSubtle).not.toBe(palenightTheme.backgroundPanel)
  })

  it("maps Claude Code's dark palette to terminal theme roles", () => {
    expect(claudeCodeTheme).toMatchObject({
      primary: "#e98563",
      secondary: "#b1b9f9",
      success: "#92a877",
      text: "#ffffff",
      background: "#1f1f1f",
      backgroundPanel: "#1f1f1f",
      backgroundElement: "#373737",
      border: "#505050",
      borderActive: "#da7756",
    })

    for (const token of ["error", "success", "info"] as const) {
      expect(
        contrastRatio(claudeCodeTheme[token], claudeCodeTheme.backgroundPanel),
      ).toBeGreaterThanOrEqual(4.5)
    }
  })

  it("gives the Noodle theme the colors of the app icon", () => {
    expect(noodleTheme).toMatchObject({
      primary: "#63dbcd",
      secondary: "#8cd5e2",
      accent: "#f1da8d",
      success: "#72dc8c",
      text: "#f2efe1",
      textMuted: "#95a6a2",
      background: "#0d1819",
      backgroundPanel: "#0d1819",
      backgroundElement: "#152223",
      border: "#283636",
      borderActive: "#63dbcd",
      borderSubtle: "#425051",
    })
  })

  it("uses Noodle as the default theme", () => {
    expect(DEFAULT_THEME_NAME).toBe("noodle")
    expect(THEMES[DEFAULT_THEME_INDEX]).toBe(noodleTheme)
  })
})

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

/** The selected row of the desktop app: --selected in gui/src/styles/base.css. */
function selectedRow({ text, background }: Theme) {
  const channel = (hex: string, at: number) =>
    parseInt(hex.slice(at, at + 2), 16)
  return `#${[1, 3, 5]
    .map((at) =>
      Math.round(channel(text, at) * 0.1 + channel(background, at) * 0.9)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`
}

// Both apps show these colors as they are.
describe.each(THEMES.map((theme) => [theme.name, theme] as const))(
  "%s",
  (_, theme) => {
    it("has readable text on every surface", () => {
      const { text, background, backgroundPanel, backgroundElement } = theme
      for (const surface of [background, backgroundPanel])
        expect(contrastRatio(text, surface)).toBeGreaterThanOrEqual(7)
      for (const surface of [
        background,
        backgroundPanel,
        backgroundElement,
        selectedRow(theme),
      ])
        for (const name of [
          "primary",
          "secondary",
          "accent",
          "error",
          "warning",
          "success",
          "info",
          "textMuted",
        ] as const)
          expect(
            contrastRatio(theme[name], surface),
            `${name} on ${surface}`,
          ).toBeGreaterThanOrEqual(4.5)
      // The thumb of a scrollbar.
      expect(
        contrastRatio(theme.borderActive, backgroundPanel),
      ).toBeGreaterThanOrEqual(3)
    })

    it("keeps muted text apart from text", () => {
      expect(contrastRatio(theme.text, theme.textMuted)).toBeGreaterThanOrEqual(
        1.29,
      )
    })

    it.each([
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
      // A key and a string, in the desktop and in the terminal app.
      ["secondary", "accent"],
      ["secondary", "success"],
    ] as const)("tells %s from %s", (a, b) => {
      expect(difference(theme[a], theme[b])).toBeGreaterThan(7)
    })
  },
)

describe("contrastOnPrimary", () => {
  it("returns light text for a dark primary", () => {
    expect(contrastOnPrimary({ ...systemTheme, primary: "#003333" })).toBe(
      "#f0f0f0",
    )
  })

  for (let i = 0; i < THEMES.length; i++) {
    const theme = THEMES[i]!
    it(`returns the higher-contrast text for ${theme.name} primary`, () => {
      const result = contrastOnPrimary(theme)
      const other = result === "#1a1a1a" ? "#f0f0f0" : "#1a1a1a"
      expect(contrastRatio(theme.primary, result)).toBeGreaterThanOrEqual(
        contrastRatio(theme.primary, other),
      )
    })
  }
})

describe("generateSystemTheme", () => {
  it("maps ANSI colors and builds opaque dark surfaces", () => {
    const theme = generateSystemTheme(terminalColors("#000000", "#ffffff"))
    expect(theme).toMatchObject({
      primary: "#00aaaa",
      secondary: "#aa00aa",
      accent: "#00aaaa",
      error: "#aa0000",
      warning: "#aaaa00",
      success: "#00aa00",
      info: "#00aaaa",
      text: "#ffffff",
      background: "transparent",
      backgroundPanel: "#000000",
      backgroundElement: "#1a1a1a",
      borderDimmest: "#090909",
      borderSubtle: "#333333",
      border: "#3c3c3c",
      borderActive: "#444444",
    })
  })

  it("builds a darkening surface ramp for light terminals", () => {
    const theme = generateSystemTheme(terminalColors("#ffffff", "#000000"))
    expect(theme).toMatchObject({
      text: "#000000",
      backgroundPanel: "#ffffff",
      backgroundElement: "#e6e6e6",
      borderDimmest: "#f7f7f7",
      borderSubtle: "#cccccc",
      border: "#c3c3c3",
      borderActive: "#bbbbbb",
    })
  })

  it("returns no generated theme when palette detection is unavailable", () => {
    const colors = terminalColors(null, null)
    colors.palette.fill(null)
    expect(generateSystemTheme(colors)).toBeNull()
    expect(systemTheme).toEqual({ ...noodleTheme, name: "system" })
  })
})

describe("contrastOnSecondary", () => {
  it("returns dark text for a light secondary", () => {
    const lightTheme = {
      ...THEMES[0]!,
      secondary: "#ffffff",
    }
    expect(contrastOnSecondary(lightTheme)).toBe("#1a1a1a")
  })

  it("returns light text for a dark secondary", () => {
    const darkTheme = {
      ...THEMES[0]!,
      secondary: "#000000",
    }
    expect(contrastOnSecondary(darkTheme)).toBe("#f0f0f0")
  })

  it("returns dark text for a mid-tone secondary with higher contrast", () => {
    const midToneTheme = {
      ...THEMES[0]!,
      secondary: "#808080",
    }
    expect(contrastOnSecondary(midToneTheme)).toBe("#1a1a1a")
  })

  for (let i = 0; i < THEMES.length; i++) {
    const theme = THEMES[i]!
    const result = contrastOnSecondary(theme)
    it(`returns a valid hex fg for ${theme.name} secondary (${theme.secondary})`, () => {
      expect(result).toMatch(/^#1a1a1a$|^#f0f0f0$/)
    })
  }
})
