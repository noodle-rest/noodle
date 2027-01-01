import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"
import * as yaml from "../yaml"
import type { AppProxySettings } from "../schema"
import { parseAppProxyStrict } from "../proxy"
import { FONT_SIZE } from "../fontSize"
import { isExternalEditorId, type ExternalEditorId } from "../externalEditor"

export const CONFIG_FILE_NAME = "config.yml"
export type ThemeMode = "system" | "light" | "dark"
export interface NoodleConfig {
  theme: string
  /** Only for the desktop app, which is dark by default. */
  theme_mode?: ThemeMode
  layout: "stacked" | "side-by-side"
  confirm_undo_all: boolean
  format_on_save?: boolean
  /** Whether the desktop app shows its shortcuts, which it does by default. */
  gui_shortcuts?: boolean
  /** The size of the text in the desktop app, in pixels. */
  gui_font_size?: number
  /** Whether the desktop app shows the last status of each request, and its Git changes. */
  gui_last_status?: boolean
  gui_git_changes?: boolean
  /** Whether the code editors of the desktop app break long lines. */
  gui_wrap_lines?: boolean
  collections: string[]
  external_editor?: ExternalEditorId
  proxy?: AppProxySettings
}
const isFontSize = (value: unknown): value is number =>
  Number.isInteger(value) &&
  (value as number) >= FONT_SIZE.min &&
  (value as number) <= FONT_SIZE.max
export const DEFAULT_CONFIG: NoodleConfig = {
  theme: "noodle",
  layout: "stacked",
  confirm_undo_all: true,
  format_on_save: false,
  collections: [],
}
export function normalizeCollectionPath(path: string): string {
  return resolve(path)
}
export function normalizeCollectionPaths(paths: string[]): string[] {
  const seen = new Set<string>()
  return paths.reduce<string[]>((out, path) => {
    if (!path.trim()) return out
    const normalized = normalizeCollectionPath(path)
    if (!seen.has(normalized)) {
      seen.add(normalized)
      out.push(normalized)
    }
    return out
  }, [])
}
export function upsertCollectionPath(paths: string[], path: string): string[] {
  if (!path.trim()) return normalizeCollectionPaths(paths)
  const normalized = normalizeCollectionPath(path)
  return [
    normalized,
    ...normalizeCollectionPaths(paths).filter((item) => item !== normalized),
  ]
}
export function appendCollectionPath(paths: string[], path: string): string[] {
  if (!path.trim()) return normalizeCollectionPaths(paths)
  return normalizeCollectionPaths([...paths, path])
}
export function normalizeConfig(config: NoodleConfig): NoodleConfig {
  const normalized: NoodleConfig = {
    ...config,
    collections: normalizeCollectionPaths(config.collections),
  }
  if (config.proxy !== undefined) {
    normalized.proxy = parseAppProxyStrict(config.proxy)
  }
  return normalized
}
export function loadConfig(configDir: string): NoodleConfig {
  let data: unknown
  try {
    data = yaml.load(readFileSync(join(configDir, CONFIG_FILE_NAME), "utf8"))
  } catch {
    return { ...DEFAULT_CONFIG }
  }
  if (!data || typeof data !== "object") return { ...DEFAULT_CONFIG }
  const obj = data as Record<string, unknown>
  return normalizeConfig({
    theme: typeof obj.theme === "string" ? obj.theme : DEFAULT_CONFIG.theme,
    ...((obj.theme_mode === "system" ||
      obj.theme_mode === "light" ||
      obj.theme_mode === "dark") && { theme_mode: obj.theme_mode }),
    layout:
      obj.layout === "side-by-side" ? "side-by-side" : DEFAULT_CONFIG.layout,
    confirm_undo_all:
      typeof obj.confirm_undo_all === "boolean"
        ? obj.confirm_undo_all
        : DEFAULT_CONFIG.confirm_undo_all,
    format_on_save: obj.format_on_save === true,
    ...(obj.gui_shortcuts === false && { gui_shortcuts: false }),
    ...(isFontSize(obj.gui_font_size) && { gui_font_size: obj.gui_font_size }),
    ...(obj.gui_last_status === true && { gui_last_status: true }),
    ...(obj.gui_git_changes === true && { gui_git_changes: true }),
    ...(obj.gui_wrap_lines === true && { gui_wrap_lines: true }),
    collections: Array.isArray(obj.collections)
      ? obj.collections.filter((v): v is string => typeof v === "string")
      : [],
    ...(isExternalEditorId(obj.external_editor)
      ? { external_editor: obj.external_editor }
      : {}),
    proxy: obj.proxy === undefined ? undefined : parseAppProxyStrict(obj.proxy),
  })
}
export function saveConfig(configDir: string, config: NoodleConfig): void {
  mkdirSync(configDir, { recursive: true })
  const normalized = normalizeConfig(config)
  writeFileSync(
    join(configDir, CONFIG_FILE_NAME),
    yaml.dump(normalized),
    "utf8",
  )
}
