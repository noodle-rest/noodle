import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test"
import { act, useState, type ComponentProps } from "react"
import type { BoxRenderable } from "@opentui/core"
import { useRenderer } from "@opentui/react"
import { KeymapProvider } from "@opentui/keymap/react"
import { existsSync, readFileSync } from "node:fs"
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import {
  filestore,
  loadRuns,
  loadTimeline,
  loadTimelineBody,
  saveFolder,
  saveTimelineEntry,
} from "../../src/filestore"
import * as filestoreModule from "../../src/filestore"
import { createNoodleKeymap } from "../../src/hooks/useKeymap"
import { executor } from "../../src/requests"
import type { Response, TimelineEntry } from "../../src/schema"
import { AppInner } from "../../src/ui/AppInner"
import { bindingDefaults } from "../../src/ui/keybind"
import * as uiState from "../../src/ui/tabs/uiState"
import * as formatting from "../../src/ui/editor/codeFormatting"
import * as viewModule from "../../src/ui/MainView"
import { RendererProvider } from "../../src/ui/RendererContext"
import { ThemeProvider } from "../../src/ui/theme"
import * as toast from "../../src/ui/Toast"
import * as environmentEditorModule from "../../src/hooks/useEnvironmentEditor"
import * as externalEditorModule from "../../src/externalEditor"
import * as runnerModule from "../../src/hooks/useCollectionRunner"
import * as actionsModule from "../../src/ui/useCollectionFileActions"
import { createTestRender, waitForHookState } from "../testRender"

const testRender = createTestRender()
const noop = () => {}
const yes = () => true
// Stable, as in the app: new ones would refresh every binding.
const keybinds = bindingDefaults()
let setHistoryLimit!: (limit: number) => void

function Harness({
  dir,
  mode = "collection",
  envNames = [],
  externalEditor,
}: {
  dir: string
  envNames?: string[]
  mode?: "collection" | "browse"
  externalEditor?: externalEditorModule.ExternalEditor
}) {
  const renderer = useRenderer()
  const [keymap] = useState(() => createNoodleKeymap(renderer))
  const [historyLimit, setLimit] = useState(50)
  setHistoryLimit = setLimit
  return (
    <KeymapProvider keymap={keymap}>
      <ThemeProvider activeIndex={0} previewIndex={null}>
        <RendererProvider renderer={renderer}>
          <AppInner
            appConfigDir={dir}
            collectionDir={dir}
            environmentsDir={join(dir, ".environments")}
            envNames={envNames}
            envColors={{}}
            activeIndex={0}
            previewIndex={null}
            setPreviewIndex={noop}
            onThemeChange={noop}
            keybinds={keybinds}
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
            externalEditor={externalEditor}
            onExternalEditorChange={noop}
            onLayoutChange={yes}
            onEnvChange={noop}
            onEnvListChanged={async () => {}}
            appProxyCredentials={{}}
            collectionProxyCredentials={{}}
            tlsPassphrases={{}}
            cookiesEnabled={false}
            timelineMaxEntries={historyLimit}
            formatOnSave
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
            initialLastRequestId="users"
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

describe("folder tabs and request history in the TUI", () => {
  let dir: string
  let h: Awaited<ReturnType<typeof testRender>>
  let view!: ComponentProps<typeof viewModule.MainView>
  let actions!: ReturnType<typeof actionsModule.useCollectionFileActions>
  let environments!: ReturnType<
    typeof environmentEditorModule.useEnvironmentEditor
  >
  let notify: ReturnType<typeof spyOn<typeof toast, "showToast">>
  let spies: { mockRestore: () => void }[] = []

  // The request users.yml and the folder users/ have the same ID.
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "noodle-app-folders-"))
    await mkdir(join(dir, "users"))
    await writeFile(join(dir, "settings.yml"), "schema_version: 2\n")
    for (const path of ["users", "orders"])
      await saveFolder(dir, {
        id: path,
        name: path,
        path,
        children: [],
        scripts: { pre: "const ready = 1" },
      })
    for (const id of ["users", "users/get", "orders/get"])
      await filestore.saveRequest(dir, {
        id,
        name: `Request ${id}`,
        method: "GET",
        url: "https://example.com",
        headers: {},
        params: [],
        timeout: 0,
      })
    const mainView = viewModule.MainView
    const useEditor = environmentEditorModule.useEnvironmentEditor
    const useActions = actionsModule.useCollectionFileActions
    notify = spyOn(toast, "showToast").mockImplementation(() => {})
    spies = [
      notify,
      spyOn(environmentEditorModule, "useEnvironmentEditor").mockImplementation(
        (props) => {
          environments = useEditor(props)
          return environments
        },
      ),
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
  })
  afterEach(async () => {
    if (!h.renderer.isDestroyed) await act(async () => h.renderer.destroy())
    for (const spy of spies) spy.mockRestore()
    await rm(dir, { recursive: true, force: true })
  })

  async function start(
    mode?: "collection" | "browse",
    options: Partial<ComponentProps<typeof Harness>> = {},
  ) {
    h = await act(async () =>
      testRender(<Harness dir={dir} mode={mode} {...options} />, {
        width: 120,
        height: 40,
        kittyKeyboard: true,
      }),
    )
    await waitForHookState(h, () => view?.draft.draft?.id === "users")
  }
  async function restart(mode?: "collection" | "browse") {
    await act(async () => h.renderer.destroy())
    view = undefined!
    await start(mode)
  }
  const selectFolder = async (path: string) => {
    await act(async () => view.onFolderSelect?.(path))
    await waitForHookState(h, () => view.folderDraft.folderDraft?.path === path)
  }
  const focusFolder = async () => {
    await act(async () => view.onPaneFocus?.("folder"))
    await waitForHookState(h, () => view.focus === "folder")
  }
  const openTab = async (
    tab: Parameters<typeof view.folderEb.enterBrowseAt>[0],
  ) => {
    await act(async () => view.folderEb.enterBrowseAt(tab))
    await h.renderOnce()
  }
  const state = () => {
    const path = join(dir, ".noodle", "ui-state.yml")
    return existsSync(path) ? readFileSync(path, "utf8") : ""
  }
  const response = (body: string): Response => ({
    status: 200,
    statusText: "OK",
    headers: {},
    body,
    timeMs: 5,
  })

  it("reopens each folder on its last tab, also after a restart", async () => {
    await start()
    await act(async () => view.eb.enterBrowseAt("body"))
    await selectFolder("users")
    expect(view.folderEb.activeTab).toBe("meta")
    await openTab("activity")
    await selectFolder("orders")
    expect(view.folderEb.activeTab).toBe("meta")
    await openTab("preScript")
    await selectFolder("users")
    expect(view.folderEb.activeTab).toBe("activity")
    await selectFolder("orders")
    expect(view.folderEb.activeTab).toBe("preScript")

    const tabs = "folder_tabs:\n  users: activity\n  orders: preScript\n"
    await waitForHookState(
      h,
      () => state().includes(tabs) && state().includes("request: body"),
    )
    await restart()
    await waitForHookState(h, () => view.eb.activeTab === "body")
    await selectFolder("users")
    expect(view.folderEb.activeTab).toBe("activity")
    await selectFolder("orders")
    expect(view.folderEb.activeTab).toBe("preScript")

    // General is the default, so it is removed instead of stored.
    await openTab("meta")
    await waitForHookState(h, () => !state().includes("orders: preScript"))
    expect(state()).toContain("users: activity")
    expect(state()).not.toContain("orders:")
  })

  it("edits the tags of a folder and opens it in the editor", async () => {
    const launch = spyOn(
      externalEditorModule,
      "launchExternalEditor",
    ).mockResolvedValue()
    spies.push(launch)
    await start("collection", {
      externalEditor: { id: "zed", label: "Zed", command: ["zed"] },
    })
    await selectFolder("users")
    await focusFolder()
    await openTab("meta")
    const press = (key: "down" | "up") =>
      act(async () => h.mockInput.pressArrow(key))
    const enter = () => act(async () => h.mockInput.pressEnter())
    const tags = () => view.folderDraft.folderDraft?.tags
    const add = async (tag: string) => {
      await enter()
      await h.waitForFrame((frame) => frame.includes("Add Tag"))
      await act(async () => h.mockInput.typeText(tag))
      await enter()
      await waitForHookState(h, () => tags()?.at(-1) === tag)
    }
    await press("down")
    await add("smoke")
    await press("down")
    await add("slow")
    expect(await h.waitForFrame((frame) => frame.includes("#slow"))).toMatch(
      /Tags: +#smoke +#slow +\+ Add tag/,
    )
    expect(h.captureCharFrame()).toContain(
      "The folder on disk. Enter opens it in the external editor",
    )
    expect(view.folderDraft.dirtyPaths).toEqual(new Set(["users"]))

    // Its own key removes the selected tag.
    await press("up")
    await act(async () => h.mockInput.pressKey("d", { ctrl: true }))
    await waitForHookState(h, () => tags()?.join() === "slow")
    await act(async () => h.mockInput.pressKey("s", { ctrl: true }))
    await waitForHookState(h, () => view.folderDraft.dirtyPaths.size === 0)
    expect(readFileSync(join(dir, "users", "folder.yml"), "utf8")).toContain(
      "tags:\n  - slow\n",
    )

    for (let row = 0; row < 3; row++) await press("down")
    await enter()
    expect(launch.mock.calls.map(([, target]) => target)).toEqual([
      join(dir, "users"),
    ])
    // The location stays selected when the tags come back.
    await act(async () => view.folderDraft.setTags([]))
    await act(async () => h.mockInput.pressKey("r", { ctrl: true }))
    await waitForHookState(h, () => tags()?.join() === "slow")
    await enter()
    expect(launch).toHaveBeenCalledTimes(2)

    // A click does the same, and one on a tag edits it.
    const at = async (text: string) => {
      const lines = (await h.waitForFrame((f) => f.includes(text))).split("\n")
      const y = lines.findIndex((line) => line.includes(text))
      return [lines[y]!.indexOf(text) + 1, y] as const
    }
    const location = await at("Location: users")
    await act(async () => h.mockMouse.click(...location))
    expect(launch).toHaveBeenCalledTimes(3)
    const tag = await at("#slow")
    await act(async () => h.mockMouse.click(...tag))
    await h.waitForFrame((frame) => frame.includes("Edit Tag"))
  })

  it("changes no tags in browse mode", async () => {
    await writeFile(join(dir, "users", "folder.yml"), "tags: [smoke]\n")
    await start("browse")
    await selectFolder("users")
    await focusFolder()
    await openTab("meta")
    await act(async () => h.mockInput.pressArrow("down"))
    await act(async () => h.mockInput.pressKey("d", { ctrl: true }))
    const frame = await h.waitForFrame((frame) => frame.includes("#smoke"))
    expect(frame).not.toContain("Enter opens it")
    expect(view.folderDraft.dirtyPaths.size).toBe(0)
  })

  it.each([
    ["none", () => {}],
    ["one without changes", () => view.folderDraft.setTags([])],
    ["one that is reverted later", () => view.folderDraft.setTags(["mine"])],
  ])(
    "compares a folder with what a reload brought in, with %s as draft",
    async (name, change) => {
      await start()
      await selectFolder("users")
      await act(async () => change())
      await saveFolder(dir, {
        id: "users",
        name: "users",
        path: "users",
        children: [],
        tags: ["smoke"],
      })
      await act(async () => actions.executeInitPending())
      if (name.includes("reverted")) {
        await waitForHookState(h, () =>
          view.items.some(
            (item) => item.type === "folder" && item.data.tags?.[0] === "smoke",
          ),
        )
        expect(view.folderDraft.folderDraft?.tags).toEqual(["mine"])
        await act(async () => view.folderDraft.revertAll())
      }
      await waitForHookState(
        h,
        () => view.folderDraft.folderDraft?.tags?.[0] === "smoke",
      )
      expect(view.folderDraft.isDirty).toBe(false)
      await act(async () => view.folderDraft.setTags([]))
      expect(view.folderDraft.isDirty).toBe(true)
      await act(async () => view.folderDraft.setTags(["smoke"]))
      expect(view.folderDraft.isDirty).toBe(false)
    },
  )

  it("saves a folder when the collection reloads during formatting", async () => {
    const release = Promise.withResolvers<void>()
    const format = formatting.formatCodeFields
    const formatCall = spyOn(formatting, "formatCodeFields").mockImplementation(
      async (...args) => {
        await release.promise
        return format(...args)
      },
    )
    spies.push(formatCall)
    await start()
    await selectFolder("users")
    await openTab("activity")
    await act(async () => view.folderDraft.setDescription("edited"))
    await act(async () => void actions.handleFolderSave())
    await waitForHookState(h, () => formatCall.mock.calls.length === 1)
    await filestore.saveRequest(dir, {
      id: "users/fresh",
      name: "Fresh",
      method: "GET",
      url: "https://example.com",
      headers: {},
      params: [],
      timeout: 0,
    })
    await act(async () => actions.executeInitPending())
    const hasFresh = () =>
      view.folderDraft.folderDraft?.children.some(
        (item) => item.type === "request" && item.data.name === "Fresh",
      )
    await waitForHookState(h, () => hasFresh() === true)
    await act(async () => release.resolve())
    await waitForHookState(h, () => !view.folderDraft.isDirty)
    expect(readFileSync(join(dir, "users", "folder.yml"), "utf8")).toContain(
      "description: edited",
    )
    expect(hasFresh()).toBe(true)
  })

  it("keeps tags that a reload brings in during formatting", async () => {
    const release = Promise.withResolvers<void>()
    const format = formatting.formatCodeFields
    const formatCall = spyOn(formatting, "formatCodeFields").mockImplementation(
      async (...args) => {
        await release.promise
        return format(...args)
      },
    )
    spies.push(formatCall)
    await start()
    await selectFolder("users")
    await act(async () => void actions.handleFolderSave())
    await waitForHookState(h, () => formatCall.mock.calls.length === 1)
    await saveFolder(dir, {
      id: "users",
      name: "users",
      path: "users",
      children: [],
      scripts: { pre: "const ready = 1" },
      tags: ["smoke"],
    })
    await act(async () => actions.executeInitPending())
    await waitForHookState(
      h,
      () => view.folderDraft.folderDraft?.tags?.[0] === "smoke",
    )
    await act(async () => release.resolve())
    await waitForHookState(h, () =>
      notify.mock.calls.some(([message]) => message === "Operation failed"),
    )
    expect(readFileSync(join(dir, "users", "folder.yml"), "utf8")).toContain(
      "smoke",
    )
  })

  it("keeps General when it is chosen while the saved tabs load", async () => {
    await mkdir(join(dir, ".noodle"))
    await writeFile(
      join(dir, ".noodle", "ui-state.yml"),
      "folder_tabs:\n  users: activity\n  gone: auth\n",
    )
    const release = Promise.withResolvers<void>()
    const load = uiState.loadFolderTabs
    let loaded: Promise<unknown> | undefined
    spies.push(
      spyOn(uiState, "loadFolderTabs").mockImplementation((path) => {
        const result = release.promise.then(() => load(path))
        loaded = result
        return result
      }),
    )
    await start()
    await selectFolder("users")
    await openTab("meta")
    await act(async () => {
      release.resolve()
      await loaded
    })
    await selectFolder("orders")
    await selectFolder("users")
    expect(view.folderEb.activeTab).toBe("meta")

    // The saved tab of a folder that no longer exists is not kept either.
    await saveFolder(dir, {
      id: "gone",
      name: "gone",
      path: "gone",
      children: [],
    })
    await act(async () => actions.executeInitPending())
    await waitForHookState(h, () =>
      view.items.some(
        (item) => item.type === "folder" && item.data.path === "gone",
      ),
    )
    await selectFolder("gone")
    expect(view.folderEb.activeTab).toBe("meta")
  })

  it("opens General for unknown tabs and script tabs that are now empty", async () => {
    await mkdir(join(dir, ".noodle"))
    await writeFile(
      join(dir, ".noodle", "ui-state.yml"),
      "folder_tabs:\n  users: postScript\n  orders: future\n",
    )
    await start()
    for (const path of ["users", "orders"]) {
      await selectFolder(path)
      expect(view.folderEb.activeTab).toBe("meta")
    }
  })

  it("forgets the tab of a deleted folder", async () => {
    await start()
    await selectFolder("orders")
    await openTab("auth")
    await waitForHookState(h, () => state().includes("orders: auth"))
    await act(async () => {
      await rm(join(dir, "orders"), { recursive: true })
      actions.executeInitPending()
    })
    await waitForHookState(h, () => !state().includes("orders: auth"))
    await saveFolder(dir, {
      id: "orders",
      name: "orders",
      path: "orders",
      children: [],
    })
    await act(async () => actions.executeInitPending())
    await waitForHookState(h, () =>
      view.items.some(
        (item) => item.type === "folder" && item.data.path === "orders",
      ),
    )
    await selectFolder("orders")
    expect(view.folderEb.activeTab).toBe("meta")
  })

  it("switches folder tabs in browse mode without writing a file", async () => {
    await start("browse")
    await selectFolder("users")
    await openTab("activity")
    expect(view.folderEb.activeTab).toBe("activity")
    await selectFolder("orders")
    expect(view.folderEb.activeTab).toBe("meta")
    await openTab("headers")
    // A write would be queued before this one, which starts later.
    await restart()
    await act(async () => view.eb.enterBrowseAt("auth"))
    await waitForHookState(h, () => state().includes("request: auth"))
    expect(state()).not.toContain("folder_tabs")
  })

  it("refreshes Activity when a send finishes after its folder is selected", async () => {
    const pending = Promise.withResolvers<Response>()
    spies.push(spyOn(executor, "send").mockReturnValue(pending.promise))
    await start()
    await act(async () => view.onRequestSelect?.("users/get"))
    await waitForHookState(h, () => view.draft.draft?.id === "users/get")
    await act(async () => view.onSend?.())
    await selectFolder("users")
    await openTab("activity")
    await waitForHookState(h, () =>
      h.captureCharFrame().includes("No activity yet."),
    )
    await act(async () => pending.resolve(response("late")))
    await h.renderOnce()
    await waitForHookState(h, () =>
      h.captureCharFrame().includes("of 1 result"),
    )
    expect(h.captureCharFrame()).toContain("Request users/get")
  })

  it("refreshes Activity with the saved records when a Runner run ends", async () => {
    const ci = process.env.CI
    delete process.env.CI
    let runner!: ReturnType<typeof runnerModule.useCollectionRunner>
    const useRunner = runnerModule.useCollectionRunner
    const release = Promise.withResolvers<void>()
    spies.push(
      spyOn(executor, "send").mockImplementation(async () => {
        await release.promise
        return response("ok")
      }),
      spyOn(runnerModule, "useCollectionRunner").mockImplementation(
        (options) => (runner = useRunner(options)),
      ),
    )
    await writeFile(join(dir, "settings.yml"), "cookies:\n  enabled: false\n")
    try {
      await start()
      // Opening the Runner selects the requests, and leaving it keeps them.
      await act(async () => h.mockInput.pressKey("F5"))
      await waitForHookState(h, () => runner.canRun)
      await act(async () => h.mockInput.pressEscape())
      await selectFolder("users")
      await openTab("activity")
      await waitForHookState(h, () =>
        h.captureCharFrame().includes("No activity yet."),
      )
      await act(async () => void runner.run())
      await waitForHookState(h, () => runner.phase === "running")
      release.resolve()
      await waitForHookState(h, () =>
        h.captureCharFrame().includes("of 1 result"),
      )
      expect(await loadRuns(dir, "users/get")).toMatchObject([
        { source: "runner", sent: 1, failed: 0 },
      ])
      // The Timeline tab still holds manual sends only.
      expect(await loadTimeline(dir, "users/get")).toEqual([])
    } finally {
      if (ci !== undefined) process.env.CI = ci
    }
  })

  const stored = (status: number) => ({
    status,
    statusText: "",
    headers: {},
    body: "ok",
    timeMs: 5,
    size: 2,
  })
  const saveSend = (
    id: string,
    timestamp: number,
    entry: Partial<TimelineEntry> = {},
  ) =>
    saveTimelineEntry(dir, id, {
      timestamp,
      request: {
        id,
        name: id,
        method: "GET",
        url: "https://example.com",
        headers: {},
        params: [],
      },
      response: stored(200),
      ...entry,
    })

  it.each(["collection", "browse"] as const)(
    "opens a failure at its Timeline entry and a request at its URL (%s)",
    async (mode) => {
      const now = Date.now()
      const failed = await saveSend("users/get", now - 180_000, {
        response: stored(418),
      })
      await saveSend("users/get", now - 60_000)
      const row = (id: string) =>
        h.renderer.root.findDescendantById(id) as BoxRenderable | undefined
      const highlighted = (id: string) =>
        waitForHookState(h, () => (row(id)?.backgroundColor.a ?? 0) > 0)
      const failure = `activity-failure-users/get-${failed.id}`

      await start(mode)
      await selectFolder("users")
      if (mode === "collection")
        await act(async () => view.folderDraft.setDescription("draft"))
      await openTab("activity")
      await focusFolder()
      await highlighted("activity-request-users/get")
      await act(async () => h.mockInput.pressArrow("down"))
      await highlighted(failure)
      await act(async () => h.mockInput.pressEnter())
      await waitForHookState(h, () => view.draft.draft?.id === "users/get")
      expect(view.focus).toBe("response")
      // The failure is the older of the two entries.
      await highlighted("tl-1")

      const jump = async (letter: string) => {
        await act(async () => h.mockInput.pressKey("g"))
        await act(async () => h.mockInput.pressKey(letter))
      }
      await jump("e")
      await waitForHookState(h, () => row("tl-1") === undefined)
      await jump("l")
      await waitForHookState(h, () => row("tl-1") !== undefined)

      await selectFolder("users")
      expect(view.folderEb.activeTab).toBe("activity")
      if (mode === "collection")
        expect(view.folderDraft.folderDraft?.description).toBe("draft")
      await focusFolder()
      await highlighted("activity-request-users/get")
      await act(async () => h.mockInput.pressEnter())
      await waitForHookState(h, () => view.draft.draft?.id === "users/get")
      expect(view.focus).toBe("urlbar")
      if (mode === "browse") expect(state()).toBe("")
    },
  )

  describe("exporting the activity", () => {
    const previous = process.env.NOODLE_DOWNLOADS_DIR
    let downloads: string
    beforeEach(() => {
      downloads = join(dir, "downloads")
      process.env.NOODLE_DOWNLOADS_DIR = downloads
    })
    afterEach(() => {
      if (previous === undefined) delete process.env.NOODLE_DOWNLOADS_DIR
      else process.env.NOODLE_DOWNLOADS_DIR = previous
    })
    const openPalette = async () => {
      await act(async () => h.mockInput.pressKey("p", { ctrl: true }))
      await act(async () => h.mockInput.typeText("export folder"))
      await h.renderOnce()
    }
    const exportActivity = async () => {
      notify.mockClear()
      await openPalette()
      await act(async () => h.mockInput.pressEnter())
      await waitForHookState(h, () => notify.mock.calls.length > 0)
      return notify.mock.calls[0]!
    }

    it.each(["collection", "browse"] as const)(
      "saves the selected folder without overwriting a file (%s)",
      async (mode) => {
        await mkdir(join(dir, ".environments"))
        await writeFile(join(dir, ".environments/dev.env"), "A=1\n")
        await saveSend("users/get", 1_000, { envName: "dev" })
        await saveSend("orders/get", 1_000, { envName: "dev" })
        await start(mode, { envNames: ["dev"] })
        await selectFolder("users")
        const [message, variant] = await exportActivity()
        expect(variant).toBe("success")
        expect(message).toContain("users-dev-activity.csv")
        await exportActivity()
        const rows = (name: string) =>
          readFileSync(join(downloads, name), "utf8").split("\r\n").slice(1)
        expect(rows("users-dev-activity.csv")).toEqual([
          expect.stringMatching(
            /^dev,Request users\/get,GET,sent,1,1,\d+,\d+,/,
          ),
          "",
        ])
        expect(rows("users-dev-activity(1).csv")).toEqual(
          rows("users-dev-activity.csv"),
        )
      },
    )

    it.each(["collection", "browse"] as const)(
      "exports with x only while the Activity tab is focused (%s)",
      async (mode) => {
        await saveSend("users/get", 1_000)
        await start(mode)
        await selectFolder("users")
        const footer = () => h.captureCharFrame().includes("export CSV")
        const pressX = () => act(async () => h.mockInput.pressKey("x"))
        await openTab("activity")
        await act(async () => view.onPaneFocus?.("sidebar"))
        await waitForHookState(h, () => view.focus === "sidebar" && !footer())
        await pressX()
        await focusFolder()
        await openTab("headers")
        await waitForHookState(h, () => !footer())
        await pressX()
        await openTab("activity")
        await waitForHookState(h, footer)
        expect(existsSync(downloads)).toBe(false)
        await pressX()
        await waitForHookState(h, () => notify.mock.calls.length > 0)
        expect(notify.mock.calls).toEqual([
          [expect.stringContaining("users-activity.csv"), "success"],
        ])
        expect(await readdir(downloads)).toEqual(["users-activity.csv"])
      },
    )

    it("uses a changed history limit", async () => {
      for (const timestamp of [1_000, 2_000, 3_000])
        await saveSend("users/get", timestamp)
      await start()
      await selectFolder("users")
      await act(async () => setHistoryLimit(2))
      await openTab("activity")
      await focusFolder()
      await act(async () => h.mockInput.pressKey("x"))
      await waitForHookState(h, () => notify.mock.calls.length > 0)
      expect(
        readFileSync(join(downloads, "users-activity.csv"), "utf8"),
      ).toContain("GET,sent,2,2,")
    })

    it("reports a failure, and is absent without a selected folder", async () => {
      await writeFile(downloads, "not a folder")
      await start()
      await openPalette()
      expect(h.captureCharFrame()).not.toContain("Export Folder Activity")
      await act(async () => h.mockInput.pressEscape())
      await selectFolder("users")
      expect(await exportActivity()).toEqual([
        "Failed to export activity as users-activity.csv",
        "error",
      ])
    })
  })

  it("follows each change of the active environment", async () => {
    await mkdir(join(dir, ".environments"))
    for (const name of ["dev", "prod"])
      await writeFile(join(dir, ".environments", `${name}.env`), "A=1\n")
    await saveSend("users/get", Date.now(), { envName: "dev" })
    const environment = (name: string) =>
      waitForHookState(h, () => view.activityControls.environment === name)
    await start("collection", { envNames: ["dev", "prod"] })
    await selectFolder("users")
    await openTab("activity")
    // The history load must not end after the test.
    await waitForHookState(
      h,
      () =>
        h.renderer.root.findDescendantById("activity-request-users/get") !==
        undefined,
    )
    await environment("dev")
    const cycle = () =>
      act(async () => h.mockInput.pressKey("u", { ctrl: true }))
    await act(async () => view.onPaneFocus?.("sidebar"))
    await cycle()
    await environment("prod")
    for (const tab of ["activity", "meta"] as const) {
      await openTab(tab)
      await focusFolder()
      await cycle()
      await environment(tab === "activity" ? "dev" : "prod")
    }

    // While a field is edited, the key belongs to the field.
    await act(async () => h.mockInput.pressEnter())
    await waitForHookState(h, () => view.folderEb.editState.mode === "editing")
    await cycle()
    await h.renderOnce()
    expect(view.activityControls.environment).toBe("prod")
  })

  it.each([false, true])(
    "keeps the activity of a renamed environment (unreadable file: %p)",
    async (unreadable) => {
      const environmentsDir = join(dir, ".environments")
      await mkdir(environmentsDir)
      await writeFile(join(environmentsDir, "dev.env"), "A=1\n")
      await saveSend("users", Date.now(), { envName: "dev" })
      if (unreadable) {
        await saveSend("orders/get", Date.now(), { envName: "dev" })
        await writeFile(join(dir, ".timeline/orders/get.yml"), "[")
      }
      await start("collection", { envNames: ["dev"] })
      await waitForHookState(h, () => view.timelineEntries.length === 1)
      const version = view.historyVersion
      await act(() => environments.openEditor("dev"))
      await act(async () => environments.setName("development"))
      await act(() => environments.save())
      await waitForHookState(
        h,
        () => view.timelineEntries[0]?.envName === "development",
      )
      expect(environments.error).toBeNull()
      expect(view.historyVersion).toBeGreaterThan(version!)
      const warning =
        "Renamed dev to development, but some saved history still has the old name"
      if (unreadable) expect(notify).toHaveBeenCalledWith(warning, "warning")
      else expect(notify).not.toHaveBeenCalledWith(warning, "warning")
    },
  )

  it("keeps history with a request renamed during a send", async () => {
    const large = "x".repeat(20_000)
    const pending = Promise.withResolvers<Response>()
    spies.push(
      spyOn(executor, "send")
        .mockResolvedValueOnce(response(large))
        .mockReturnValueOnce(pending.promise),
    )
    await start()
    await act(async () => view.onSend?.())
    await waitForHookState(h, () => view.timelineEntries.length === 1)
    await act(async () => view.onSend?.())
    await waitForHookState(h, () => view.responseState.status === "sending")

    // Already deleted outside Noodle: the history still moves.
    await rm(join(dir, "users.yml"))
    await act(async () =>
      actions.handleEditRequestConfirm(
        "All Users",
        "GET",
        "https://example.com",
        "orders",
      ),
    )
    const id = "orders/all-users"
    await waitForHookState(
      h,
      () =>
        view.draft.draft?.id === id &&
        view.timelineEntries[0]?.request.id === id,
    )
    expect(view.timelineEntries).toHaveLength(1)
    const ref = view.timelineEntries[0]!.response!.bodyRef!
    expect(await loadTimelineBody(dir, id, ref)).toBe(large)

    await act(async () => pending.resolve(response("late")))
    await waitForHookState(h, () => view.timelineEntries.length === 2)
    expect(view.timelineEntries[0]).toMatchObject({
      request: { id },
      response: { body: "late" },
    })
    expect(await loadTimeline(dir, id)).toHaveLength(2)
    expect(existsSync(join(dir, ".timeline", "users.yml"))).toBe(false)
    expect(existsSync(join(dir, "users.yml"))).toBe(false)
  })

  it("leaves history with the old request when its file cannot be deleted", async () => {
    spies.push(
      spyOn(executor, "send").mockResolvedValue(response("ok")),
      spyOn(filestoreModule, "deleteRequest").mockRejectedValue(
        new Error("busy"),
      ),
    )
    await start()
    await act(async () => view.onSend?.())
    await waitForHookState(h, () => view.timelineEntries.length === 1)
    await act(async () =>
      actions.handleEditRequestConfirm(
        "All Users",
        "GET",
        "https://example.com",
      ),
    )
    await waitForHookState(h, () => view.draft.draft?.id === "all-users")
    expect(notify.mock.calls.at(-1)).toEqual([
      "Saved All Users, but its old file could not be deleted",
      "warning",
    ])
    expect(await loadTimeline(dir, "users")).toHaveLength(1)
    expect(await loadTimeline(dir, "all-users")).toEqual([])
  })

  it("renames a request and warns when its history cannot be moved", async () => {
    await mkdir(join(dir, ".timeline"))
    await writeFile(join(dir, ".timeline", "users.yml"), "entries: [")
    await start()
    await act(async () =>
      actions.handleEditRequestConfirm(
        "All Users",
        "GET",
        "https://example.com",
      ),
    )
    await waitForHookState(h, () => view.draft.draft?.id === "all-users")
    expect(notify.mock.calls.at(-1)).toEqual([
      "Saved All Users, but its history could not be moved",
      "warning",
    ])
    expect(existsSync(join(dir, "users.yml"))).toBe(false)
    expect(readFileSync(join(dir, ".timeline", "users.yml"), "utf8")).toBe(
      "entries: [",
    )
  })
})
