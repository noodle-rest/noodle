import type { ThemeMode } from "../../src/config"
import { FONT_SIZE } from "../../src/fontSize"
import { noodleTheme, THEMES } from "../../src/ui/theme-data"
import { LIGHT_THEMES } from "./lightThemes"

/** Whether the computer is in light mode, which the mode "system" follows. */
export const systemLight = () => matchMedia("(prefers-color-scheme: light)")

const isLight = (mode: ThemeMode) =>
  mode === "light" || (mode === "system" && systemLight().matches)

/** What an environment can also have as its color. The dark themes have their own. */
const LIGHT_TINTS = {
  backgroundPanel: "var(--background)",
  backgroundElement: "color-mix(in srgb, var(--text) 8%, var(--background))",
  border: "color-mix(in srgb, var(--text) 16%, var(--background))",
  borderSubtle: "color-mix(in srgb, var(--text) 26%, var(--background))",
  borderActive: "var(--primary)",
}

// shortcut: "system" uses the Noodle colors; follow the OS appearance when themes
// are shared live.
export function colorsOf(name: string | null, light: boolean) {
  const theme =
    THEMES.find((candidate) => candidate.name === name) ?? noodleTheme
  if (!light) return theme
  return {
    ...LIGHT_TINTS,
    ...(LIGHT_THEMES[theme.name] ?? LIGHT_THEMES.noodle!),
  }
}

export function applyTheme(name: string | null, mode: ThemeMode = "dark") {
  const light = isLight(mode)
  const root = document.documentElement
  root.classList.toggle("light", light)
  for (const [key, value] of Object.entries(colorsOf(name, light)))
    if (key !== "name") root.style.setProperty(`--${key}`, value)
}

/** Every text has its size in rem, of 10px at the default size; icons and controls keep theirs. */
export function applyFontSize(size: number) {
  document.documentElement.style.fontSize = `${(size / FONT_SIZE.default) * 10}px`
  // An editor measures its lines again only then.
  window.dispatchEvent(new Event("resize"))
}
/** How much larger the text is than at the default size. */
export const textScale = () =>
  parseFloat(getComputedStyle(document.documentElement).fontSize) / 10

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
