import {
  noodleTheme,
  relativeLuminance,
  THEMES,
  type Theme,
} from "../../src/ui/theme-data"

export const COLOR_NAMES = [
  "primary",
  "secondary",
  "accent",
  "error",
  "warning",
  "success",
  "info",
] as const

/** Where a theme has one color for two meanings, such as POST and DELETE. From its own palette, where that has one. */
const noodle = { accent: "#d3a4dc" }
const FIXES: Record<string, Partial<Theme>> = {
  carbonfox: { accent: "#3ddbd9" },
  "claude-code": { error: "#ff6b80" },
  everforest: { secondary: "#83c092", warning: "#dbbc7f", info: "#7fbbb3" },
  flexoki: { primary: "#d0a215", warning: "#ec8b49" },
  github: { info: "#58a6ff" },
  kanagawa: { accent: "#98bb6c" },
  material: { info: "#82aaff" },
  mercury: { accent: "#77c599" },
  noodle,
  nord: { accent: "#a3be8c", warning: "#ebcb8b" },
  palenight: { info: "#82aaff" },
  solarized: { info: "#268bd2" },
  system: noodle,
  tokyonight: { accent: "#86e1fc", warning: "#ffc777" },
  vesper: { info: "#a0c4ff" },
  zenburn: { error: "#f0a0a0", success: "#9fc59f", info: "#94bff3" },
}

export function contrast(a: string, b: string) {
  const [dark, light] = [relativeLuminance(a), relativeLuminance(b)].sort(
    (x, y) => x - y,
  )
  return (light! + 0.05) / (dark! + 0.05)
}

/** `amount` of `color` over `base`, like `color-mix` in the styles. */
export function mix(color: string, base: string, amount: number) {
  const channel = (hex: string, at: number) =>
    parseInt(hex.slice(at, at + 2), 16)
  return `#${[1, 3, 5]
    .map((at) =>
      Math.round(channel(color, at) * amount + channel(base, at) * (1 - amount))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`
}

/** The color, with as much white as it needs to be readable. Every theme is dark. */
function readable(color: string, background: string, ratio: number) {
  let result = color
  for (let white = 0.02; contrast(result, background) < ratio; white += 0.02)
    result = mix("#ffffff", color, white)
  return result
}

/** The colors of a theme in this app. The terminal app shows them unchanged. */
export function desktopTheme(original: Theme): Theme {
  const theme = { ...original, ...FIXES[original.name] }
  theme.text = readable(theme.text, theme.background, 7)
  // The lightest surface below text: --selected in base.css.
  const selected = mix(theme.text, theme.background, 0.1)
  for (const name of [...COLOR_NAMES, "textMuted"] as const)
    theme[name] = readable(theme[name], selected, 4.5)
  return theme
}

const themes = THEMES.map(desktopTheme)

// shortcut: "system" uses the Noodle colors; follow the OS appearance when themes
// are shared live.
export function applyTheme(name: string | null) {
  const theme =
    themes.find((candidate) => candidate.name === name) ??
    desktopTheme(noodleTheme)
  const root = document.documentElement.style
  for (const [key, value] of Object.entries(theme))
    if (key !== "name") root.setProperty(`--${key}`, value)
}

export const themeChoices = themes.map((theme) => ({
  name: theme.name,
  detail: theme.name === "system" ? "Noodle colors in this app" : undefined,
  swatches: [
    theme.background,
    theme.primary,
    theme.success,
    theme.warning,
    theme.error,
  ],
}))
