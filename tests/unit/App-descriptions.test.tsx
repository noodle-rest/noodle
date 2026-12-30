import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test"
import { act, useState, type ComponentProps } from "react"
import { useRenderer } from "@opentui/react"
import { KeymapProvider } from "@opentui/keymap/react"
import {
  RGBA,
  type ScrollBoxRenderable,
  type TextareaRenderable,
} from "@opentui/core"
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { filestore, saveFolder } from "../../src/filestore"
import { createNoodleKeymap } from "../../src/hooks/useKeymap"
import { lang } from "../../src/lang"
import { AppInner } from "../../src/ui/AppInner"
import { bindingDefaults } from "../../src/ui/keybind"
import * as viewModule from "../../src/ui/MainView"
import { RendererProvider } from "../../src/ui/RendererContext"
import { ThemeProvider } from "../../src/ui/theme"
import { THEMES } from "../../src/ui/theme-data"
import * as actionsModule from "../../src/ui/useCollectionFileActions"
import { createTestRender, waitForHookState } from "../testRender"

const testRender = createTestRender()
const noop = () => {}
const yes = () => true

function Harness({
  dir,
  mode = "collection",
}: {
  dir: string
  mode?: "collection" | "browse"
}) {
  const renderer = useRenderer()
  const [keymap] = useState(() => createNoodleKeymap(renderer))
  return (
    <KeymapProvider keymap={keymap}>
      <ThemeProvider activeIndex={0} previewIndex={null}>
        <RendererProvider renderer={renderer}>
          <AppInner
            appConfigDir={dir}
            collectionDir={dir}
            environmentsDir={join(dir, ".environments")}
            envNames={[]}
            envColors={{}}
            activeIndex={0}
            previewIndex={null}
            setPreviewIndex={noop}
            onThemeChange={noop}
            keybinds={bindingDefaults()}
            onKeybindChange={yes}
            settingsScope="global"
            globalSettingsCategory="appearance"
            collectionSettingsCategory="general"
            onSettingsScopeChange={noop}
            onGlobalSettingsCategoryChange={noop}
            onCollectionSettingsCategoryChange={noop}
            initialLayout="stacked"
            confirmUndoAll={false}
            onConfirmUndoAllChange={noop}
            externalEditors={[]}
            onExternalEditorChange={noop}
            onLayoutChange={yes}
            onEnvChange={noop}
            onEnvListChanged={async () => {}}
            appProxyCredentials={{}}
            collectionProxyCredentials={{}}
            tlsPassphrases={{}}
            cookiesEnabled={false}
            timelineMaxEntries={0}
            noProxy
            systemProxy={{ bypass: [] }}
            onAppProxyChange={yes}
            onCollectionProxyChange={yes}
            onAppProxyCredentialsChange={async () => true}
            onCollectionProxyCredentialsChange={async () => true}
            onProxyAuthDisable={async () => true}
            onTlsPassphraseChange={async () => true}
            onTlsProfileRemove={async () => true}
            onCollectionSettingsChange={yes}
            onCollectionScriptsChange={async () => true}
            initialLastRequestId="users/get"
            collectionPaths={[dir]}
            collectionSettingsByPath={{}}
            activeCollectionDir={dir}
            onCollectionsChange={yes}
            onRegisterCollection={() => null}
            onCollectionChange={noop}
            onReloadCollection={noop}
            onCollectionBootstrapped={noop}
            onCollectionImported={noop}
            mode={mode}
          />
        </RendererProvider>
      </ThemeProvider>
    </KeymapProvider>
  )
}

describe("documentation in the TUI", () => {
  let dir: string
  let h: Awaited<ReturnType<typeof testRender>>
  let view!: ComponentProps<typeof viewModule.MainView>
  let actions!: ReturnType<typeof actionsModule.useCollectionFileActions>
  let spies: { mockRestore: () => void }[] = []

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "noodle-app-descriptions-"))
    await mkdir(join(dir, "users"))
    await writeFile(join(dir, "settings.yml"), "schema_version: 2\n")
    await saveFolder(dir, {
      id: "users",
      name: "Users",
      path: "users",
      children: [],
      description: "old",
    })
    await filestore.saveRequest(dir, {
      id: "users/get",
      name: "Get",
      description: "old",
      method: "GET",
      url: "https://example.com",
      headers: {},
      params: [],
      timeout: 0,
      tags: ["smoke"],
    })
    const mainView = viewModule.MainView
    const useActions = actionsModule.useCollectionFileActions
    spies = [
      spyOn(viewModule, "MainView").mockImplementation((props) => {
        view = props
        return mainView(props)
      }),
      spyOn(actionsModule, "useCollectionFileActions").mockImplementation(
        (args) => {
          actions = useActions(args)
          return actions
        },
      ),
    ]
    h = await act(async () =>
      testRender(<Harness dir={dir} />, {
        width: 100,
        height: 40,
        // A plain Esc byte is only recognized after a timeout, outside act().
        kittyKeyboard: true,
      }),
    )
    await waitForHookState(h, () => view?.draft.draft?.id === "users/get")
    await h.renderOnce()
  })
  afterEach(async () => {
    for (const spy of spies) spy.mockRestore()
    await rm(dir, { recursive: true, force: true })
  })

  const key = async (press: () => void) => {
    await act(async () => press())
    await h.renderOnce()
  }
  const file = (kind: "request" | "folder") =>
    readFile(
      join(dir, "users", kind === "request" ? "get.yml" : "folder.yml"),
      "utf8",
    )

  async function open(kind: "request" | "folder") {
    if (kind === "folder") {
      await act(async () => view.onFolderSelect?.("users"))
      await act(async () => view.onPaneFocus?.("folder"))
      await act(async () => view.folderEb.enterBrowseAt("documentation", 0))
    } else {
      await act(async () => view.onPaneFocus?.("request"))
      await act(async () => view.eb.enterBrowseAt("documentation", 0))
    }
    const id = `${kind}-documentation`
    await key(() => h.mockInput.pressEnter())
    const input = h.renderer.root.findDescendantById(
      `${id}-input`,
    ) as TextareaRenderable
    expect(input.cursorOffset).toBe(0)
    await key(() => input.gotoBufferEnd())
    return input
  }
  const state = (kind: "request" | "folder") =>
    kind === "request"
      ? {
          dirty: view.draft.isDirty,
          text: view.draft.draft?.description,
          mode: view.eb.editState.mode,
        }
      : {
          dirty: view.folderDraft.isDirty,
          text: view.folderDraft.folderDraft?.description,
          mode: view.folderEb.editState.mode,
        }

  it.each(["request", "folder"] as const)(
    "edits, saves, and cancels a %s description with the keyboard",
    async (kind) => {
      const before = await file(kind)
      const input = await open(kind)
      expect(input.plainText).toBe("old")
      expect(h.captureCharFrame()).toContain("new line")
      await act(async () => h.mockInput.typeText(" $VAR"))
      await key(() => h.mockInput.pressEnter())
      await act(async () => h.mockInput.typeText("- item"))
      await h.renderOnce()
      expect(state(kind)).toEqual({
        dirty: false,
        text: "old",
        mode: "editing",
      })
      await key(() => h.mockInput.pressTab())
      expect(state(kind)).toEqual({
        dirty: true,
        text: "old $VAR\n- item",
        mode: "browsing",
      })
      expect(h.captureCharFrame()).toContain("- item")
      expect(await file(kind)).toBe(before)

      await key(() => h.mockInput.pressKey("s", { ctrl: true }))
      await waitForHookState(h, () => !state(kind).dirty)
      const saved = await file(kind)
      expect(saved).toContain("description: |-\n  old $VAR\n  - item\n")

      await key(() => h.mockInput.pressEnter())
      await act(async () => h.mockInput.typeText(" discarded"))
      await key(() => h.mockInput.pressEscape())
      await waitForHookState(h, () => state(kind).mode === "browsing")
      expect(state(kind)).toEqual({
        dirty: false,
        text: "old $VAR\n- item",
        mode: "browsing",
      })
      expect(await file(kind)).toBe(saved)
    },
  )

  it.each(["request", "folder"] as const)(
    "reverts only the %s description and clears it when emptied",
    async (kind) => {
      const input = await open(kind)
      await act(async () => input.setText("new"))
      await key(() => h.mockInput.pressTab())
      if (kind === "request")
        await act(async () => view.draft.setSendCookies(false))
      expect(state(kind).text).toBe("new")
      await key(() => h.mockInput.pressKey("d", { ctrl: true }))
      expect(state(kind).text).toBe("old")
      if (kind === "request") {
        expect(view.draft.draft?.sendCookies).toBe(false)
        expect(view.draft.isDirty).toBe(true)
      }

      await key(() => h.mockInput.pressEnter())
      await act(async () => {
        const field = h.renderer.root.findDescendantById(
          `${kind}-documentation-input`,
        ) as TextareaRenderable
        field.setText("")
      })
      await key(() => h.mockInput.pressTab())
      await key(() => h.mockInput.pressKey("s", { ctrl: true }))
      await waitForHookState(h, () => !state(kind).dirty)
      expect(await file(kind)).not.toContain("description")
    },
  )

  it.each([
    ["request", "F3"],
    ["request", "F4"],
    ["request", "F5"],
    ["folder", "F4"],
    ["folder", "F5"],
  ] as const)(
    "keeps an open %s description edit when %s opens another view",
    async (kind, shortcut) => {
      await open(kind)
      await act(async () => h.mockInput.typeText(" kept"))
      await key(() => h.mockInput.pressKey(shortcut))
      expect(h.captureCharFrame()).not.toContain("old kept")
      await key(() => h.mockInput.pressEscape())
      await waitForHookState(h, () => state(kind).mode !== "editing")
      expect(state(kind)).toMatchObject({ dirty: true, text: "old kept" })
    },
  )

  it.each(["request", "folder"] as const)(
    "commits a %s description edit when the pane is clicked, not its text",
    async (kind) => {
      const input = await open(kind)
      await act(async () => h.mockInput.typeText(" more"))
      await act(async () => h.mockMouse.click(input.x + 1, input.y))
      await h.renderOnce()
      expect(state(kind).mode).toBe("editing")
      expect(input.focused).toBe(true)
      await act(async () => h.mockMouse.click(input.x + 1, input.y - 1))
      await h.renderOnce()
      expect(state(kind)).toMatchObject({ dirty: true, text: "old more" })
      expect(state(kind).mode).not.toBe("editing")
    },
  )

  it.each(["request", "folder"] as const)(
    "scrolls a long %s description inside the pane at 80x24",
    async (kind) => {
      const lines = Array.from({ length: 20 }, (_, i) => `L${i + 1}`)
      if (kind === "folder")
        await act(async () => view.onFolderSelect?.("users"))
      await act(async () => {
        const draft = kind === "request" ? view.draft : view.folderDraft
        draft.setDescription(lines.join("\n"))
      })
      await act(async () => h.resize(80, 24))
      const input = await open(kind)
      await key(() => h.mockInput.pressEnter({ shift: true }))
      await act(async () => h.mockInput.typeText("LAST"))
      await h.renderOnce()
      expect(h.captureCharFrame()).toContain("LAST")
      const id = `${kind}-documentation`
      const bar = h.renderer.root.findDescendantById(`${id}-scrollbar`)!
      const barX = bar.x
      expect(bar.visible).toBe(true)
      const thumb = h
        .captureSpans()
        .lines.slice(bar.y, bar.y + bar.height)
        .flatMap((line) => line.spans)
        .find((span) => span.text === "▄")
      expect(thumb?.fg.toString()).toBe(
        RGBA.fromHex(THEMES[0]!.borderActive).toString(),
      )
      // The scrollbar scrolls the text without ending the edit.
      await act(async () => h.mockMouse.click(bar.x, bar.y))
      await h.renderOnce()
      await h.renderOnce()
      expect(h.captureCharFrame()).not.toContain("LAST")
      expect(state(kind).mode).toBe("editing")
      expect(input.focused).toBe(true)
      await act(async () => h.mockInput.typeText("HERE"))
      await h.renderOnce()
      expect(h.captureCharFrame()).toContain("HERE")
      await key(() => h.mockInput.pressTab())
      expect(state(kind).text).toEndWith("L20\nLAST")
      expect(state(kind).text).toContain("HERE")

      const box = h.renderer.root.findDescendantById(
        `${id}-text`,
      ) as ScrollBoxRenderable
      // The text keeps its size and scrolls inside.
      expect(box.height).toBe(input.height)
      expect(box.verticalScrollBar.x).toBe(barX)
      expect(h.captureCharFrame()).not.toContain("LAST")
      const pane = box.y
      for (let i = 0; i < 5; i++)
        await key(() => h.mockInput.pressKey("\x1b[6~"))
      expect(h.captureCharFrame()).toContain("LAST")
      expect(box.y).toBe(pane)
      await key(() => h.mockInput.pressKey("\x1b[5~"))
      expect(h.captureCharFrame()).not.toContain("LAST")
      await act(async () => {
        for (let i = 0; i < 10; i++)
          await h.mockMouse.scroll(box.x + 1, box.y + 1, "down")
      })
      await h.renderOnce()
      expect(h.captureCharFrame()).toContain("LAST")
    },
  )

  it.each(["request", "folder"] as const)(
    "shows the Markdown of a %s formatted until it is edited",
    async (kind) => {
      if (kind === "folder")
        await act(async () => view.onFolderSelect?.("users"))
      await act(async () => {
        const draft = kind === "request" ? view.draft : view.folderDraft
        draft.setDescription("# Title\n\nSome **bold** text")
      })
      await act(async () =>
        kind === "request"
          ? view.eb.enterBrowseAt("documentation", 0)
          : view.folderEb.enterBrowseAt("documentation", 0),
      )
      await waitForHookState(h, () =>
        h.captureCharFrame().includes("Some bold text"),
      )
      expect(h.captureCharFrame()).not.toContain("# Title")
      const input = await open(kind)
      expect(input.plainText).toBe("# Title\n\nSome **bold** text")
      expect(h.captureCharFrame()).toContain("**bold**")
    },
  )

  it.each(["request", "folder"] as const)(
    "hides the empty Documentation tab of a %s until it is opened",
    async (kind) => {
      if (kind === "folder")
        await act(async () => view.onFolderSelect?.("users"))
      const setText = (text: string) =>
        act(async () => {
          const draft = kind === "request" ? view.draft : view.folderDraft
          draft.setDescription(text)
        })
      await h.renderOnce()
      const tab = () => h.renderer.root.findDescendantById("tab-documentation")
      expect(tab()).toBeDefined()
      await setText("")
      await h.renderOnce()
      expect(tab()).toBeUndefined()
      await act(async () => {
        if (kind === "request") view.eb.enterBrowseAt("documentation", 0)
        else view.folderEb.enterBrowseAt("documentation", 0)
      })
      await h.renderOnce()
      expect(tab()).toBeDefined()
      expect(h.captureCharFrame()).toContain("No documentation yet")
    },
  )

  it.each(["request", "folder"] as const)(
    "focuses and scrolls the documentation of a %s in browse mode",
    async (kind) => {
      const text = Array.from({ length: 60 }, (_, i) => `- L${i + 1}`)
      const file = kind === "request" ? "get.yml" : "folder.yml"
      const path = join(dir, "users", file)
      await writeFile(
        path,
        (await readFile(path, "utf8")).replace(
          "description: old",
          `description: |-\n${text.map((line) => `  ${line}`).join("\n")}`,
        ),
      )
      view = undefined!
      h = await act(async () =>
        testRender(<Harness dir={dir} mode="browse" />, {
          width: 100,
          height: 40,
          kittyKeyboard: true,
        }),
      )
      await waitForHookState(h, () => view?.draft.draft?.id === "users/get")
      if (kind === "folder")
        await act(async () => view.onFolderSelect?.("users"))
      await act(async () => {
        if (kind === "request") view.eb.enterBrowseAt("documentation", 0)
        else view.folderEb.enterBrowseAt("documentation", 0)
      })
      if (kind === "request") await act(async () => view.eb.exitBrowse())
      await act(async () => view.onPaneFocus?.("sidebar"))
      await h.renderOnce()
      const box = h.renderer.root.findDescendantById(
        `${kind}-documentation-text`,
      ) as ScrollBoxRenderable
      await act(async () => h.mockMouse.click(box.x + 2, box.y + 1))
      await h.renderOnce()
      expect(view.focus).toBe(kind)
      expect(state(kind).mode).not.toBe("editing")
      await key(() => h.mockInput.pressArrow("down"))
      expect(box.scrollTop).toBe(1)
      // Not behind the hints of the jump mode.
      await key(() => h.mockInput.pressKey("g"))
      await key(() => h.mockInput.pressArrow("down"))
      expect(box.scrollTop).toBe(1)
    },
  )

  it("keeps a request description when cloning, renaming, and moving", async () => {
    const description = async (id: string) =>
      lang.parseRequest(id, await readFile(join(dir, `${id}.yml`), "utf8"))
        .description
    const exists = (id: string) => Bun.file(join(dir, `${id}.yml`)).exists()
    await act(async () => actions.handleCloneRequestConfirm("Copy"))
    await waitForHookState(h, () => view.draft.draft?.id === "users/copy")
    expect(await description("users/copy")).toBe("old")
    await act(async () =>
      actions.handleEditRequestConfirm(
        "Renamed",
        "GET",
        "https://example.com",
        "users",
      ),
    )
    await waitForHookState(h, () => view.draft.draft?.id === "users/renamed")
    expect(await description("users/renamed")).toBe("old")
    await act(async () =>
      actions.handleEditRequestConfirm("Renamed", "GET", "https://example.com"),
    )
    await waitForHookState(h, () => view.draft.draft?.id === "renamed")
    expect(await description("renamed")).toBe("old")
    expect(await exists("users/get")).toBe(true)
  })
})
