import type { ThemeMode } from "../../src/config"
import { noodleTheme, THEMES } from "../../src/ui/theme-data"
import { LIGHT_THEMES } from "./lightThemes"

/** Whether the computer is in light mode, which the mode "system" follows. */
export const systemLight = () => matchMedia("(prefers-color-scheme: light)")

const isLight = (mode: ThemeMode) =>
  mode === "light" || (mode === "system" && systemLight().matches)

// shortcut: "system" uses the Noodle colors; follow the OS appearance when themes
// are shared live.
function colorsOf(name: string | null, light: boolean) {
  const theme =
    THEMES.find((candidate) => candidate.name === name) ?? noodleTheme
  return light ? (LIGHT_THEMES[theme.name] ?? LIGHT_THEMES.noodle!) : theme
}

export function applyTheme(name: string | null, mode: ThemeMode = "dark") {
  const light = isLight(mode)
  const root = document.documentElement
  root.classList.toggle("light", light)
  for (const [key, value] of Object.entries(colorsOf(name, light)))
    if (key !== "name") root.style.setProperty(`--${key}`, value)
}

export const themeChoices = (mode: ThemeMode) => {
  const light = isLight(mode)
  return THEMES.map(({ name }) => {
    const { background, primary, success, warning, error } = colorsOf(
      name,
      light,
    )
    return {
      name,
      detail: name === "system" ? "Noodle colors in this app" : undefined,
      swatches: [background, primary, success, warning, error],
    }
  })
}

export const THEME_MODES: Record<ThemeMode, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
}
