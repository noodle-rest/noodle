import {
  contrastOnPrimary,
  noodleTheme,
  THEMES,
  type Theme,
} from "../../src/ui/theme-data"

// shortcut: "system" uses the Noodle colors; follow the OS appearance when themes
// are shared live.
export function applyTheme(name: string | null) {
  const theme: Theme =
    THEMES.find((candidate) => candidate.name === name) ?? noodleTheme
  const root = document.documentElement.style
  for (const [key, value] of Object.entries(theme))
    if (key !== "name") root.setProperty(`--${key}`, value)
  root.setProperty("--onPrimary", contrastOnPrimary(theme))
}

export const themeChoices = THEMES.map((theme) => ({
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
