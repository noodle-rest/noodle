import { describe, it, expect, beforeEach, afterEach } from "bun:test"
import { mkdtemp, mkdir, rm } from "node:fs/promises"
import { writeFileSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import * as yaml from "js-yaml"

import {
  appendCollectionPath,
  loadConfig,
  saveConfig,
  upsertCollectionPath,
  type NoodleConfig,
  CONFIG_FILE_NAME,
} from "../../src/hooks/useConfig"
import { DEFAULT_THEME_NAME } from "../../src/ui/theme-data"

const DEFAULTS: NoodleConfig = {
  theme: DEFAULT_THEME_NAME,
  layout: "stacked",
  confirm_undo_all: true,
  format_on_save: false,
  collections: [],
}

describe("loadConfig", () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "noodle-config-"))
    await mkdir(dir, { recursive: true })
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it("persists format_on_save and ignores non-boolean values", () => {
    saveConfig(dir, { ...DEFAULTS, format_on_save: true })
    expect(loadConfig(dir).format_on_save).toBe(true)
    writeFileSync(join(dir, CONFIG_FILE_NAME), 'format_on_save: "true"\n')
    expect(loadConfig(dir).format_on_save).toBe(false)
  })
  it("keeps the hidden shortcuts of the desktop app", () => {
    saveConfig(dir, { ...DEFAULTS, gui_shortcuts: false })
    expect(loadConfig(dir).gui_shortcuts).toBe(false)
    writeFileSync(join(dir, CONFIG_FILE_NAME), 'gui_shortcuts: "false"\n')
    expect(loadConfig(dir).gui_shortcuts).toBeUndefined()
    saveConfig(dir, { ...DEFAULTS, theme_mode: "light" })
    expect(loadConfig(dir).theme_mode).toBe("light")
    writeFileSync(join(dir, CONFIG_FILE_NAME), "theme_mode: sepia\n")
    expect(loadConfig(dir).theme_mode).toBeUndefined()
  })
  it("keeps the font size, the marks, and the wrapped lines of the desktop app", () => {
    const gui = {
      gui_font_size: 16,
      gui_last_status: true,
      gui_git_changes: true,
      gui_wrap_lines: true,
    }
    saveConfig(dir, { ...DEFAULTS, ...gui })
    expect(loadConfig(dir)).toMatchObject(gui)
    for (const size of ["11", "19", "14.5", '"16"']) {
      writeFileSync(
        join(dir, CONFIG_FILE_NAME),
        `gui_font_size: ${size}\ngui_last_status: "yes"\n`,
      )
      expect(loadConfig(dir)).toEqual(DEFAULTS)
    }
  })
  it("returns defaults when file does not exist", () => {
    const result = loadConfig(dir)
    expect(result).toEqual(DEFAULTS)
  })

  it("reads valid YAML file", () => {
    const collections = [join(dir, "CollectionA"), join(dir, "collectionB")]
    writeFileSync(
      join(dir, CONFIG_FILE_NAME),
      yaml.dump({
        theme: "dracula",
        layout: "side-by-side",
        collections,
      }),
      "utf8",
    )
    const result = loadConfig(dir)
    expect(result).toEqual({
      theme: "dracula",
      layout: "side-by-side",
      confirm_undo_all: true,
      format_on_save: false,
      collections,
    })
  })

  it("returns defaults for invalid YAML", () => {
    writeFileSync(join(dir, CONFIG_FILE_NAME), "{ broken: yaml: : ", "utf8")
    const result = loadConfig(dir)
    expect(result).toEqual(DEFAULTS)
  })

  it("returns defaults on empty file", () => {
    writeFileSync(join(dir, CONFIG_FILE_NAME), "", "utf8")
    const result = loadConfig(dir)
    expect(result).toEqual(DEFAULTS)
  })

  it("handles partial file — missing fields get defaults", () => {
    writeFileSync(join(dir, CONFIG_FILE_NAME), "theme: dracula\n", "utf8")
    const result = loadConfig(dir)
    expect(result).toEqual({
      theme: "dracula",
      layout: "stacked",
      confirm_undo_all: true,
      format_on_save: false,
      collections: [],
    })
  })

  it("confirm_undo_all defaults to true when missing from file", () => {
    writeFileSync(
      join(dir, CONFIG_FILE_NAME),
      yaml.dump({ theme: "dracula", layout: "stacked" }),
      "utf8",
    )
    const result = loadConfig(dir)
    expect(result.confirm_undo_all).toBe(true)
  })

  it("confirm_undo_all: false round-trips through save/load", () => {
    saveConfig(dir, {
      theme: "dracula",
      layout: "stacked",
      confirm_undo_all: false,
      format_on_save: false,
      collections: [],
    })
    const result = loadConfig(dir)
    expect(result.confirm_undo_all).toBe(false)
  })

  it("loads supported external editors and ignores unknown values", () => {
    writeFileSync(join(dir, CONFIG_FILE_NAME), "external_editor: zed\n", "utf8")
    expect(loadConfig(dir).external_editor).toBe("zed")

    writeFileSync(
      join(dir, CONFIG_FILE_NAME),
      "external_editor: arbitrary-command\n",
      "utf8",
    )
    expect(loadConfig(dir).external_editor).toBeUndefined()
  })

  it("normalizes and deduplicates collections", () => {
    writeFileSync(
      join(dir, CONFIG_FILE_NAME),
      yaml.dump({
        theme: "dracula",
        layout: "stacked",
        collections: ["./collections", "./collections"],
      }),
      "utf8",
    )
    const result = loadConfig(dir)
    expect(result.collections).toHaveLength(1)
  })

  it("rejects legacy app proxy credentials", () => {
    writeFileSync(
      join(dir, CONFIG_FILE_NAME),
      "proxy:\n  mode: custom\n  url: http://$PROXY@proxy.test:8080\n  bypass:\n    - localhost\n",
      "utf8",
    )
    expect(() => loadConfig(dir)).toThrow(
      "Proxy URL cannot contain credentials; configure authentication in Settings",
    )
  })
})

describe("appendCollectionPath", () => {
  it("adds a collection without reordering existing paths", () => {
    const first = join(tmpdir(), "CollectionA")
    const second = join(tmpdir(), "collectionB")
    const third = join(tmpdir(), "CollectionC")
    expect(appendCollectionPath([first, second], third)).toEqual([
      first,
      second,
      third,
    ])
    expect(appendCollectionPath([first, second], first)).toEqual([
      first,
      second,
    ])
  })
})

describe("upsertCollectionPath", () => {
  it("moves the opened collection to the front without duplicating it", () => {
    const first = join(tmpdir(), "CollectionA")
    const second = join(tmpdir(), "collectionB")
    expect(upsertCollectionPath([first, second], second)).toEqual([
      second,
      first,
    ])
  })
})

describe("saveConfig", () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "noodle-config-"))
    await mkdir(dir, { recursive: true })
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  it("writes YAML file", () => {
    saveConfig(dir, {
      theme: "dracula",
      layout: "side-by-side",
      confirm_undo_all: true,
      format_on_save: false,
      collections: [],
    })
    const raw = readFileSync(join(dir, CONFIG_FILE_NAME), "utf8")
    expect(yaml.load(raw)).toEqual({
      theme: "dracula",
      layout: "side-by-side",
      confirm_undo_all: true,
      format_on_save: false,
      collections: [],
    })
  })

  it("round-trips the system theme", () => {
    const input: NoodleConfig = {
      theme: "system",
      layout: "side-by-side",
      confirm_undo_all: true,
      format_on_save: false,
      collections: [],
    }
    saveConfig(dir, input)
    const result = loadConfig(dir)
    expect(result).toEqual(input)
  })

  it("round-trips app proxy settings", () => {
    const input: NoodleConfig = {
      ...DEFAULTS,
      proxy: { mode: "off" },
    }
    saveConfig(dir, input)
    expect(loadConfig(dir)).toEqual(input)
  })

  it("round-trips the external editor", () => {
    const input: NoodleConfig = {
      ...DEFAULTS,
      external_editor: "vscode",
    }
    saveConfig(dir, input)
    expect(loadConfig(dir)).toEqual(input)
  })

  it("writes and reads back null lastEnv", () => {
    saveConfig(dir, {
      theme: "monokai",
      layout: "stacked",
      confirm_undo_all: true,
      format_on_save: false,
      collections: [],
    })
    const result = loadConfig(dir)
    expect(result).toEqual({
      theme: "monokai",
      layout: "stacked",
      confirm_undo_all: true,
      format_on_save: false,
      collections: [],
    })
  })

  it("creates directory if missing", () => {
    const deepDir = join(dir, "sub", "dir")
    saveConfig(deepDir, DEFAULTS)
    const raw = readFileSync(join(deepDir, CONFIG_FILE_NAME), "utf8")
    expect(yaml.load(raw)).toEqual(DEFAULTS)
  })
})
