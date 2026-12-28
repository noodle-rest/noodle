import { afterEach, beforeEach, describe, expect, it, spyOn } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { ScrollBoxRenderable } from "@opentui/core"
import { stringWidth } from "bun"
import { act, useEffect, useRef, useState } from "react"
import { KeymapProvider, useBindings } from "@opentui/keymap/react"
import { createTestRender, waitForHookState } from "../testRender"
import { setupKeymap } from "./_helpers"
import { ThemeProvider } from "../../src/ui/theme"
import { THEMES } from "../../src/ui/theme-data"
import { FolderPane } from "../../src/ui/FolderPane"
import { useFolderDraft } from "../../src/hooks/useFolderDraft"
import { useFolderEditBrowse } from "../../src/hooks/useFolderEditBrowse"
import type {
  ActivityTarget,
  FolderActivityControls,
} from "../../src/ui/FolderActivityTab"
import { createFolderLayers } from "../../src/ui/keymap/folderLayers"
import type { AppKeymapContext } from "../../src/ui/keymap/types"
import { bindingDefaults } from "../../src/ui/keybind"
import { useEditModeSync } from "../../src/ui/useEditModeSync"
import type {
  CollectionItem,
  Folder,
  Method,
  TimelineEntry,
} from "../../src/schema"
import * as filestore from "../../src/filestore"
import { collectionActivity } from "../../src/app/services"
import { formatCollectionActivity } from "../../src/app/humanOutput"
import { flattenRequests } from "../../src/ui/tree"

const testRender = createTestRender()
const empty: Folder = { id: "api", path: "api", name: "API", children: [] }

async function mount(
  initialFolder = empty,
  interactive = true,
  {
    collectionDir = "/tmp/collection",
    width = 100,
    timelineMaxEntries = 50,
    environment = null as string | null,
    theme = THEMES[0]!,
    height = 20,
  } = {},
) {
  const { keymap, host } = setupKeymap()
  let editor!: ReturnType<typeof useFolderEditBrowse>
  let draft!: ReturnType<typeof useFolderDraft>
  let switchFolder!: (folder: Folder) => void
  let historySaved!: () => void
  let setEnvironment!: (environment: string | null) => void
  const opened: ActivityTarget[] = []
  function Harness() {
    const [folder, setFolder] = useState(initialFolder)
    switchFolder = setFolder
    const [historyVersion, setHistoryVersion] = useState(0)
    historySaved = () => setHistoryVersion((version) => version + 1)
    const [active, setActive] = useState(environment)
    setEnvironment = setActive
    const selectionRef =
      useRef<FolderActivityControls["selectionRef"]["current"]>(null)
    const activityControls: FolderActivityControls = {
      environment: active,
      open: (target) => opened.push(target),
      selectionRef,
    }
    draft = useFolderDraft(folder)
    editor = useFolderEditBrowse(draft.folderDraft, draft, {
      optionalTabMenuEnabled: interactive,
    })
    const ref = useRef(editor)
    ref.current = editor
    const layers = createFolderLayers({
      keymap,
      keybinds: bindingDefaults(),
      global: {
        modeRef: { current: interactive ? "collection" : "browse" },
        setFocus: () => {},
      },
      folder: {
        folderEbRef: ref,
        activityControlsRef: { current: activityControls },
      },
      request: {},
      actions: {},
    } as unknown as AppKeymapContext)
    useBindings(() => layers[0], [editor])
    useBindings(() => layers[2], [editor])
    useEditModeSync({
      focus: "folder",
      view: "main",
      folderEb: editor,
      eb: { editState: { mode: "inactive" } },
      envEditor: { editState: { mode: "inactive" } },
    } as Parameters<typeof useEditModeSync>[0])
    useEffect(() => {
      keymap.setData("app.focus", "folder")
      keymap.setData("app.view", "main")
    }, [])
    return (
      <FolderPane
        collectionDir={collectionDir}
        timelineMaxEntries={timelineMaxEntries}
        historyVersion={historyVersion}
        activityControls={activityControls}
        folder={draft.folderDraft}
        focused
        editState={editor.editState}
        editKey={editor.editKey}
        editValue={editor.editValue}
        setEditKey={editor.setEditKey}
        setEditValue={editor.setEditValue}
        activeTab={editor.activeTab}
        revealedOptionalTabs={editor.revealedOptionalTabs}
        tabMenuActive={editor.optionalTabMenuActive}
        onTabMenuActiveChange={editor.setOptionalTabMenuActive}
        onOptionalTabReveal={editor.revealOptionalTab}
        onTabChange={editor.enterBrowseAt}
        onInteraction={editor.commitEdit}
        onScriptChange={draft.setScript}
        onScriptExit={editor.commitEdit}
        onAuthTypeChange={draft.setAuthType}
        onApiKeyPlacementChange={draft.setApiKeyPlacement}
        activeEnv={null}
        theme={theme}
        interactive={interactive}
      />
    )
  }
  const render = await testRender(
    <KeymapProvider keymap={keymap}>
      <ThemeProvider activeIndex={0} previewIndex={null}>
        <Harness />
      </ThemeProvider>
    </KeymapProvider>,
    { width, height },
  )
  const settle = () =>
    act(async () => {
      await render.renderOnce()
    })
  await settle()
  const press = async (key: string) => {
    await act(() => {
      host.press(key)
    })
    await settle()
  }
  const click = async (id: string) => {
    const node = render.renderer.root.findDescendantById(id)!
    expect(node).toBeDefined()
    await act(async () => {
      await render.mockMouse.click(node.x + 1, node.y)
    })
    await settle()
  }
  return {
    ...render,
    settle,
    press,
    pressBatch: async (keys: string[]) => {
      await act(() => {
        for (const key of keys) host.press(key)
      })
      await settle()
    },
    click,
    opened,
    setEnvironment: (name: string | null) => act(() => setEnvironment(name)),
    keymap,
    editor: () => editor,
    draft: () => draft,
    switchFolder: async (folder: Folder) => {
      await act(() => {
        switchFolder(folder)
      })
      await settle()
    },
    historySaved: async () => {
      await act(() => {
        historySaved()
      })
    },
    openActivity: async () => {
      await act(() => {
        editor.enterBrowseAt("activity")
      })
    },
    waitFor: (check: (frame: string) => boolean) =>
      waitForHookState(render, () => check(render.captureCharFrame())),
    tab: (field: string) =>
      render.renderer.root.findDescendantById(`tab-${field}`),
  }
}

it("reveals folder script tabs with the request-style menu and skips already visible items", async () => {
  const h = await mount()
  for (const field of ["preScript", "postScript", "tests"])
    expect(h.tab(field)).toBeUndefined()
  expect(h.captureCharFrame()).toContain("+")
  expect(h.captureCharFrame()).not.toContain("▼")
  await h.click("folder-tab-add")
  expect(h.captureCharFrame()).toContain("Pre Script")
  await h.press("return")
  expect(h.editor().activeTab).toBe("preScript")
  await act(() => {
    h.draft().setScript("pre", "console.log(1)")
  })
  await h.settle()
  expect(h.captureCharFrame()).toContain("Pre Script •")
  await act(() => {
    h.draft().setScript("pre", "")
  })
  await h.settle()
  await h.click("tab-meta")
  expect(h.tab("preScript")).toBeDefined()
  expect(h.tab("postScript")).toBeUndefined()

  await h.click("folder-tab-add")
  expect(h.captureCharFrame().match(/Pre Script/g)).toHaveLength(2)
  await h.press("return")
  expect(h.editor().activeTab).toBe("postScript")
  await h.click("folder-tab-add")
  await h.press("return")
  expect(h.editor().activeTab).toBe("tests")
  await h.click("folder-tab-add")
  await h.press("return")
  expect(h.editor().activeTab).toBe("documentation")
  await h.press("escape")

  await h.switchFolder({ ...empty, id: "other", path: "other" })
  expect(h.editor().activeTab).toBe("meta")
  for (const field of ["preScript", "postScript", "tests"])
    expect(h.tab(field)).toBeUndefined()
  await h.switchFolder(empty)
  for (const field of ["preScript", "postScript", "tests"])
    expect(h.tab(field)).toBeDefined()
})

it("cycles past hidden tabs and reaches + with the keyboard in a narrow folder pane", async () => {
  const h = await mount()
  await h.press("right")
  await h.press("right")
  expect(h.editor().activeTab).toBe("auth")
  await h.press("right")
  expect(h.editor().activeTab).toBe("activity")
  await h.press("right")
  expect(h.editor().optionalTabMenuActive).toBe(true)
  await h.press("right")
  expect(h.editor().activeTab).toBe("meta")
  await h.press("left")
  expect(h.editor().optionalTabMenuActive).toBe(true)
  await act(() => {
    h.resize(35, 14)
  })
  await h.settle()
  const add = h.renderer.root.findDescendantById("folder-tab-add")!
  expect(add.x).toBeGreaterThan(0)
  expect(add.x + add.width).toBeLessThanOrEqual(35)
  await h.press("return")
  expect(h.captureCharFrame()).toContain("Pre Script")
  await h.press("down")
  await h.press("return")
  expect(h.editor().activeTab).toBe("postScript")
  expect(h.tab("postScript")).toBeDefined()
  await h.press("left")
  expect(h.editor().activeTab).toBe("auth")
  await h.press("right")
  expect(h.editor().activeTab).toBe("postScript")
})

it("preserves buffered arrow steps through the folder tab menu in both directions", async () => {
  const h = await mount()
  await h.press("left")
  expect(h.editor().optionalTabMenuActive).toBe(true)
  await h.pressBatch(["right", "right"])
  expect(h.editor().activeTab).toBe("headers")
  expect(h.editor().optionalTabMenuActive).toBe(false)
  await h.pressBatch(["left", "left", "left", "left"])
  expect(h.editor().activeTab).toBe("auth")
  expect(h.editor().optionalTabMenuActive).toBe(false)
  await h.pressBatch(["right", "right", "right", "right"])
  expect(h.editor().activeTab).toBe("headers")
  expect(h.editor().optionalTabMenuActive).toBe(false)
})

it("keeps inline and external script tabs visible and omits + in read-only mode", async () => {
  const h = await mount(
    {
      ...empty,
      scripts: { pre: "console.log(1)", post: "./after.js" },
      tests: "test('ok', () => {})",
    },
    false,
  )
  for (const label of ["Pre Script •", "Post Script •", "Tests •"])
    expect(h.captureCharFrame()).toContain(label)
  expect(h.renderer.root.findDescendantById("folder-tab-add")).toBeUndefined()
  await act(() => {
    h.editor().enterBrowseAt("activity")
    h.editor().exitBrowse()
  })
  await h.settle()
  await h.press("right")
  expect(h.editor().activeTab).toBe("meta")
  expect(h.editor().optionalTabMenuActive).toBe(false)
})

describe("folder Activity tab", () => {
  let dir: string
  let load: ReturnType<typeof spyOn<typeof filestore, "loadTimeline">>
  const originalLoad = filestore.loadTimeline

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "noodle-folder-activity-"))
    load = spyOn(filestore, "loadTimeline")
  })
  afterEach(async () => {
    load.mockRestore()
    await rm(dir, { recursive: true, force: true })
  })

  const request = (
    id: string,
    name: string,
    method: Method = "GET",
  ): CollectionItem => ({
    type: "request",
    data: {
      id,
      name,
      method,
      url: "https://example.com",
      headers: {},
      params: [],
      timeout: 0,
    },
  })
  const folder = (path: string, children: CollectionItem[]): Folder => ({
    id: path.slice(path.lastIndexOf("/") + 1),
    name: path,
    path,
    children,
  })
  const response = (status = 200, timeMs = 120, statusText = "OK") => ({
    status,
    statusText,
    headers: {},
    body: "{}",
    timeMs,
    size: 2,
  })
  const minutesAgo = (minutes: number) => Date.now() - minutes * 60_000
  const send = async (
    id: string,
    { count = 1, ...entry }: Partial<TimelineEntry> & { count?: number } = {},
  ) => {
    for (let i = 0; i < count; i++)
      await filestore.saveTimelineEntry(
        dir,
        id,
        {
          timestamp: minutesAgo(2),
          request: {
            id,
            name: id,
            method: "GET",
            url: "https://example.com",
            headers: {},
            params: [],
          },
          response: response(),
          ...entry,
        },
        100,
      )
  }
  const line = (frame: string, text: string) =>
    frame.split("\n").find((row) => row.includes(text)) ?? ""
  /** The rows below the section heading "Never sent", which is the last one. */
  const neverSent = (frame: string) => frame.split("Never sent")[1] ?? ""
  /** The rows inside the pane border, without the tab bar. */
  const content = (frame: string) =>
    frame
      .split("\n")
      .filter((row) => row.startsWith("\u2502"))
      .map((row) => row.slice(1, -1).trimEnd())
      .slice(2)
      .join("\n")
      .replace(/^\n+|\n+$/g, "")
  const openFolder = async (
    api: Folder,
    options: Parameters<typeof mount>[2] = {},
    interactive = true,
  ) => {
    const h = await mount(api, interactive, { collectionDir: dir, ...options })
    await h.openActivity()
    await h.waitFor((frame) =>
      /Environment|No activity yet|No requests in this folder/.test(frame),
    )
    await h.settle()
    return h
  }

  /** The example of the design: three requests in dev, one of them unsent. */
  const seedExample = async () => {
    for (const [status, statusText, minutes] of [
      [500, "Internal Server Error", 300],
      [500, "Internal Server Error", 240],
      [201, "Created", 200],
      [201, "Created", 190],
      [500, "Internal Server Error", 180],
    ] as const)
      await send("api/create", {
        envName: "dev",
        timestamp: minutesAgo(minutes),
        response: response(status, 4_200, statusText),
      })
    for (let i = 8; i > 0; i--)
      await send("api/list", {
        envName: "dev",
        timestamp: minutesAgo(i),
        response: response(200, i === 5 ? 900 : 120),
        ...(i === 3 && {
          ok: false,
          tests: {
            evaluated: true,
            logs: [],
            results: [
              {
                name: "returns 20 items",
                passed: false,
                message: "",
                durationMs: 1,
              },
            ],
          },
        }),
      })
    await send("api/payments/refund", {
      envName: "prod",
      timestamp: minutesAgo(30),
      response: response(404, 80, "Not Found"),
    })
    return folder("api", [
      request("api/list", "List invoices"),
      request("api/create", "Create", "POST"),
      {
        type: "folder",
        data: folder("api/payments", [
          request("api/payments/refund", "Refund"),
        ]),
      },
    ])
  }

  it("counts nested requests and names them by their path in the folder", async () => {
    await send("api/v1/payments/refund")
    const h = await openFolder(
      folder("api", [
        {
          type: "folder",
          data: folder("api/v1", [
            {
              type: "folder",
              data: folder("api/v1/payments", [
                request("api/v1/payments/refund", "Refund"),
              ]),
            },
            {
              type: "folder",
              data: folder("api/v1/orders", [
                request("api/v1/orders/refund", "Refund"),
              ]),
            },
          ]),
        },
      ]),
    )
    const frame = h.captureCharFrame()
    expect(line(frame, "v1/payments/Refund")).toContain("120ms")
    expect(neverSent(frame)).toContain("v1/orders/Refund")
    expect(neverSent(frame)).not.toContain("v1/payments/Refund")
    expect(frame).toMatch(/Sent +1 of 2 requests/)
  })

  it("settles each folder when the selection changes during a load", async () => {
    await send("slow/a")
    const release = Promise.withResolvers<void>()
    const finished: Promise<unknown>[] = []
    load.mockImplementation((...args) => {
      const result = (async () => {
        if (args[1] === "slow/a") await release.promise
        return originalLoad(...args)
      })()
      finished.push(result)
      return result
    })
    const h = await mount(folder("slow", [request("slow/a", "Slow")]), true, {
      collectionDir: dir,
    })
    await h.openActivity()
    await h.waitFor((frame) => frame.includes("Loading..."))
    expect(h.captureCharFrame()).not.toContain("No activity data.")

    await h.switchFolder(folder("none", []))
    await h.openActivity()
    await h.waitFor((frame) => frame.includes("No requests in this folder."))
    expect(h.captureCharFrame()).not.toContain("Loading...")

    await h.switchFolder(folder("fast", [request("fast/b", "Fast")]))
    await h.openActivity()
    await h.waitFor((frame) => frame.includes("No activity yet."))
    await act(async () => {
      release.resolve()
      await Promise.all(finished)
    })
    await h.settle()
    expect(h.captureCharFrame()).toContain("No activity yet.")
    expect(h.captureCharFrame()).not.toContain("Slow")
  })

  it.each(["entries: [", "just text\n"])(
    "keeps the other stats when a history file is unreadable: %s",
    async (source) => {
      await send("api/good")
      await writeFile(join(dir, ".timeline/api/bad.yml"), source)
      const h = await openFolder(
        folder("api", [request("api/good", "Good"), request("api/bad", "Bad")]),
      )
      expect(line(h.captureCharFrame(), "Good")).toContain("120ms")
      expect(line(h.captureCharFrame(), "Bad")).toContain("unreadable")
    },
  )

  it("refreshes after a saved entry and request changes, not after draft edits", async () => {
    await send("api/one")
    const api = folder("api", [request("api/one", "One")])
    const h = await openFolder(api)
    expect(h.captureCharFrame()).toContain("of 1 result")
    expect(load).toHaveBeenCalledTimes(1)

    await act(() => h.draft().setDescription("edited"))
    await h.settle()
    expect(load).toHaveBeenCalledTimes(1)

    await send("api/one")
    const release = Promise.withResolvers<void>()
    load.mockImplementationOnce(async (...args) => {
      await release.promise
      return originalLoad(...args)
    })
    await h.historySaved()
    await h.settle()
    expect(h.captureCharFrame()).toContain("of 1 result")
    await act(async () => release.resolve())
    await h.waitFor((frame) => frame.includes("of 2 results"))

    // The description draft is still open while the requests change.
    await h.switchFolder({
      ...api,
      children: [
        request("api/one", "Renamed", "POST"),
        request("api/two", "Two"),
      ],
    })
    await h.waitFor((frame) => frame.includes("Renamed"))
    expect(line(h.captureCharFrame(), "Renamed")).toContain("POST")
    expect(h.captureCharFrame()).toContain("Two")
    expect(h.draft().folderDraft?.description).toBe("edited")
  })

  it("follows the environment without reading history again", async () => {
    const h = await openFolder(await seedExample(), {
      environment: "dev",
      height: 30,
    })
    expect(load).toHaveBeenCalledTimes(3)
    const refund = () => line(h.captureCharFrame(), "payments/Refund")
    expect(h.captureCharFrame()).toMatch(/Environment +dev/)
    expect(h.captureCharFrame()).toMatch(/Success +69% of 13 results/)
    expect(neverSent(h.captureCharFrame())).toContain("payments/Refund")
    expect(h.captureCharFrame()).not.toContain("404 Not Found")

    await h.setEnvironment("prod")
    await h.settle()
    expect(h.captureCharFrame()).toMatch(/Environment +prod/)
    expect(h.captureCharFrame()).toMatch(/Success +0% of 1 result\b/)
    expect(refund()).toContain("\u2014")
    expect(neverSent(h.captureCharFrame())).not.toContain("Refund")
    expect(neverSent(h.captureCharFrame())).toContain("List invoices")
    expect(h.captureCharFrame()).toContain("404 Not Found")
    expect(h.captureCharFrame()).not.toContain("500 Internal")
    expect(load).toHaveBeenCalledTimes(3)
  })

  it("says when only other environments have sends", async () => {
    const h = await openFolder(await seedExample(), { environment: "staging" })
    let frame = h.captureCharFrame()
    expect(frame).toContain("No saved sends in staging.")
    expect(frame).toContain("Other environments have some.")
    expect(frame).not.toContain("No activity yet.")
    expect(frame).not.toContain("Recent failures")
    for (const name of ["List invoices", "Create", "payments/Refund"])
      expect(neverSent(frame)).toContain(name)

    await h.setEnvironment(null)
    await h.settle()
    frame = h.captureCharFrame()
    expect(frame).toMatch(/Environment +No environment/)
    expect(frame).toContain("No saved sends without an environment.")
  })

  it.each([true, false])(
    "opens the selected request or failure with Enter or a click (editable: %p)",
    async (interactive) => {
      const h = await openFolder(
        await seedExample(),
        { environment: "dev", height: 30 },
        interactive,
      )
      const failure = (await originalLoad(dir, "api/list")).find(
        (entry) => entry.ok === false,
      )!
      const failed = {
        requestId: "api/list",
        entryKey: failure.id!,
      }
      await h.press("return")
      await h.press("down")
      await h.press("return")
      await h.pressBatch(["down", "return"])
      await h.click("activity-request-api/payments/refund")
      await h.click(`activity-failure-api/list-${failed.entryKey}`)
      expect(h.opened).toEqual([
        { requestId: "api/list" },
        { requestId: "api/create" },
        failed,
        { requestId: "api/payments/refund" },
        failed,
      ])
      expect(h.editor().editState.mode).toBe("browsing")
    },
  )

  it("mixes runs with manual sends and shows the same numbers as the command", async () => {
    await writeFile(join(dir, "settings.yml"), "environment: dev\n")
    await mkdir(join(dir, ".environments"))
    await writeFile(join(dir, ".environments/dev.env"), "")
    const api = await seedExample()
    for (const { id, name, method } of flattenRequests(api.children))
      await filestore.saveRequest(dir, {
        id,
        name,
        method,
        url: "https://example.com",
        headers: {},
        params: [],
        timeout: 0,
      })
    const run = {
      timestamp: minutesAgo(2),
      envName: "dev",
      sent: 200,
      failed: 0,
      typicalMs: 300,
      slowestMs: 9_000,
    }
    const failed = { failed: 3, reason: "500 Internal Server Error" }
    await filestore.saveRuns(
      dir,
      [
        ["api/create", { ...run, ...failed, id: "run-1", source: "runner" }],
        ["api/payments/refund", { ...run, id: "run-2", source: "cli" }],
      ],
      50,
      0,
    )
    const h = await openFolder(api, {
      environment: "dev",
      width: 110,
      height: 30,
    })
    const frame = h.captureCharFrame()
    expect(frame).not.toContain("Never sent")
    expect(line(frame, "payments/Refund")).toMatch(/300ms +max 9.0s/)
    expect(line(frame, "3 of 200 failed")).toContain("2m  runner  POST  Create")

    const activity = await collectionActivity(dir, ["api/"])
    const printed = formatCollectionActivity(activity)
    for (const label of ["Sent", "Success"])
      expect(content(frame)).toContain(
        printed.split("\n").find((row) => row.startsWith(label))!,
      )
    for (const { name } of activity.requests) {
      const cells = (text: string, start: string) =>
        text
          .split("\n")
          .find((row) => row.includes(start))!
          .match(/\d[\d.]*m?s?\b/g)
      expect(cells(printed, `${name} `)).toEqual(
        cells(content(frame), `${name.slice("api/".length)} `),
      )
    }
    expect(activity.failures.map(({ source }) => source)).toEqual([
      "runner",
      "manual",
      "manual",
      "manual",
      "manual",
    ])

    await h.click("activity-failure-api/create-run-1")
    expect(h.opened).toEqual([{ requestId: "api/create" }])
  })

  it("still edits with Enter on the other tabs", async () => {
    const h = await openFolder(await seedExample(), { environment: "dev" })
    await act(() => h.editor().enterBrowseAt("meta"))
    await h.settle()
    await h.press("return")
    expect(h.editor().editState.mode).toBe("editing")
    expect(h.opened).toEqual([])
    await act(() => h.editor().cancelEdit())
    await h.openActivity()
    await h.waitFor((frame) => /Environment +dev/.test(frame))
  })

  it("selects rows with the keyboard, keeps them visible, and still switches tabs", async () => {
    const ids = Array.from({ length: 30 }, (_, i) => `api/r${i}`)
    await send(ids[0]!)
    await send(ids[29]!, { response: response(500, 1, "Broken") })
    const h = await openFolder(
      folder(
        "api",
        ids.map((id) => request(id, id.slice(4))),
      ),
    )
    const box = h.renderer.root.findDescendantById(
      "folder-tab-scrollbox",
    ) as ScrollBoxRenderable
    const bottom = box.scrollHeight - box.viewport.height
    expect(bottom).toBeGreaterThan(20)
    const selected = async () => {
      h.opened.length = 0
      await h.press("return")
      const { requestId, entryKey } = h.opened[0]!
      const id = entryKey
        ? `activity-failure-${requestId}-${entryKey}`
        : `activity-request-${requestId}`
      const row = h.renderer.root.findDescendantById(id)!
      expect(row.y).toBeGreaterThanOrEqual(box.viewport.y)
      expect(row.y).toBeLessThan(box.viewport.y + box.viewport.height)
      return entryKey ? "failure" : requestId.slice(4)
    }
    expect(await selected()).toBe("r0")
    await h.press("up")
    expect(await selected()).toBe("r0")
    // The sections in order: sent requests, failures, unsent requests.
    await h.press("down")
    expect(await selected()).toBe("r29")
    await h.press("down")
    expect(await selected()).toBe("failure")
    await h.press("down")
    expect(await selected()).toBe("r1")
    await h.press("pagedown")
    expect(Number((await selected()).slice(1))).toBeGreaterThan(5)
    expect(box.scrollTop).toBeGreaterThan(0)
    await h.press("end")
    expect(await selected()).toBe("r28")
    expect(box.scrollTop).toBe(bottom)
    await h.press("up")
    expect(await selected()).toBe("r27")
    await h.press("pageup")
    expect(Number((await selected()).slice(1))).toBeLessThan(25)
    await h.press("home")
    expect(await selected()).toBe("r0")
    expect(box.scrollTop).toBe(0)

    h.keymap.setData("app.overlay", "help")
    await h.press("down")
    h.keymap.setData("app.overlay", "none")
    expect(await selected()).toBe("r0")

    await h.press("end")
    await h.press("right")
    expect(h.editor().optionalTabMenuActive).toBe(true)
    await h.press("up")
    expect(box.scrollTop).toBe(bottom)
    await h.press("left")
    expect(h.editor().activeTab).toBe("activity")
    await h.press("left")
    expect(h.editor().activeTab).toBe("auth")
    expect(box.scrollTop).toBe(0)
  })

  it("shows the first row again when a new send removes the selected failure", async () => {
    const ids = Array.from({ length: 12 }, (_, i) => `api/r${i}`)
    const fail = (minutes: number) =>
      send(ids[0]!, {
        timestamp: minutesAgo(minutes),
        response: response(500, 1, `Broken ${minutes}`),
      })
    for (const id of ids.slice(1)) await send(id)
    for (const minutes of [50, 40, 30, 20, 10]) await fail(minutes)
    const h = await openFolder(
      folder(
        "api",
        ids.map((id) => request(id, id.slice(4))),
      ),
    )
    await h.press("end")
    expect(h.captureCharFrame()).toContain("Broken 50")
    expect(h.captureCharFrame()).not.toContain("Environment")
    await fail(1)
    await h.historySaved()
    await h.waitFor((frame) => frame.includes("Environment"))
    await h.press("return")
    expect(h.opened).toEqual([{ requestId: ids[0]! }])
  })

  it("marks the results when a request reached the history limit", async () => {
    await send("api/full", { count: 3 })
    const api = folder("api", [request("api/full", "Full")])
    const h = await openFolder(api, { timelineMaxEntries: 3 })
    expect(h.captureCharFrame()).toContain("of 3+ results")
    const below = await openFolder(api, { timelineMaxEntries: 4 })
    expect(below.captureCharFrame()).toContain("of 3 results")
  })

  const FRAME_120 = `
  Environment  dev
  Sent         2 of 3 requests
  Success      69% of 13 results

  GET   List invoices  120ms  max 900ms  ━━─────────────────────────────────────────────────────────────────────  1m
  POST  Create         4.2s   max 4.2s   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━  3h

  Recent failures
  3m  manual  GET   List invoices  Test failed: returns 20 items
  3h  manual  POST  Create         500 Internal Server Error
  4h  manual  POST  Create         500 Internal Server Error
  5h  manual  POST  Create         500 Internal Server Error

  Never sent
  GET  payments/Refund`
  const FRAME_80 = `
  Environment  dev
  Sent         2 of 3 requests
  Success      69% of 13 results

  GET   List invoices  120ms  max 900ms  ━──────────────────────────────  1m
  POST  Create         4.2s   max 4.2s   ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━  3h

  Recent failures
  3m  manual  GET   List invoices  Test failed: returns 20 items
  3h  manual  POST  Create         500 Internal Server Error
  4h  manual  POST  Create         500 Internal Server Error
  5h  manual  POST  Create         500 Internal Server Error

  Never sent
  GET  payments/Refund`
  const FRAME_44 = `
  Environment  dev
  Sent         2 of 3 requests
  Success      69% of 13 results

  GET   List invoices  120ms  1m
  POST  Create         4.2s   3h

  Recent failures
  3m  manual  List invoic…  Test failed…
  3h  manual  Create        500 Interna…
  4h  manual  Create        500 Interna…
  5h  manual  Create        500 Interna…

  Never sent
  GET  payments/Refund`

  it.each([
    [120, FRAME_120],
    [80, FRAME_80],
    [44, FRAME_44],
  ])(
    "renders the summary, requests, failures, and unsent requests at %i columns",
    async (width, expected) => {
      const h = await openFolder(await seedExample(), {
        environment: "dev",
        width,
        height: 26,
      })
      expect(content(h.captureCharFrame())).toBe(expected.slice(1))
    },
  )

  it("never lets columns touch or rows wrap, also with wide characters", async () => {
    const long = "List every archived payment method"
    const wide = `\u{1F680} ${"\u6771\u4EAC".repeat(7)}`
    await send("api/long", { count: 50 })
    await send("api/wide", { response: response(500, 9_000, "\u6771\u4EAC") })
    await writeFile(join(dir, ".timeline/api/bad.yml"), "[")
    const h = await openFolder(
      folder("api", [
        request("api/long", long),
        request("api/wide", wide),
        request("api/bad", "Broken history file"),
        request("api/unsent", `${wide} unsent`),
      ]),
      { height: 30 },
    )
    for (let width = 100; width >= 16; width -= 4) {
      await act(() => h.resize(width, 30))
      await h.settle()
      await h.settle()
      const frame = content(h.captureCharFrame())
      const rows = h
        .captureCharFrame()
        .split("\n")
        .filter((row) => row.startsWith("\u2502"))
      // Wide characters take two cells, so a wrong width would move the border.
      for (const row of rows) expect(stringWidth(row)).toBe(width)
      expect(rows.filter((row) => row.includes("List ev"))).toHaveLength(1)
      expect(frame).not.toMatch(/[^\s\u2502]120ms|120ms[^\s\u2502]/)
      expect(frame).not.toMatch(/[^\s\u2501\u2500][\u2501\u2500]/)
      expect(frame).not.toMatch(/[\u2501\u2500][^\s\u2501\u2500]/)
    }
  })
})
