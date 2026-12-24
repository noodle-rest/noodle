import { expect, it, spyOn } from "bun:test"
import { act, type ComponentProps } from "react"
import { useRenderer } from "@opentui/react"
import { KeymapProvider } from "@opentui/keymap/react"
import { readdirSync } from "node:fs"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import * as config from "../../src/hooks/useConfig"
import * as collectionImport from "../../src/ui/collectionImport"
import { App } from "../../src/ui/App"
import * as overlays from "../../src/ui/AppOverlays"
import { RendererProvider } from "../../src/ui/RendererContext"
import { takeToastMessage } from "../../src/ui/Toast"
import { bindingDefaults } from "../../src/ui/keybind"
import { createTestRender, waitForHookState } from "../testRender"
import { setupKeymap } from "./_helpers"

const testRender = createTestRender()

async function openImportDialog(spec?: object) {
  const dir = await mkdtemp(join(tmpdir(), "noodle-import-ui-"))
  await writeFile(join(dir, "settings.yml"), "cookies: { enabled: false }\n")
  const source = join(dir, "api.json")
  if (spec) await writeFile(source, JSON.stringify(spec))
  const { keymap, host, cleanup } = setupKeymap()
  let modal!: ComponentProps<typeof overlays.AppOverlays>
  const appOverlays = overlays.AppOverlays
  const overlaySpy = spyOn(overlays, "AppOverlays").mockImplementation(
    (props) => {
      modal = props
      return appOverlays(props)
    },
  )
  const configSpy = spyOn(config, "useConfig").mockReturnValue({
    config: {
      collections: [dir],
      theme: "noodle",
      layout: "stacked",
      confirm_undo_all: false,
    },
    updateConfig: () => {},
  })
  function Harness() {
    const renderer = useRenderer()
    return (
      <RendererProvider renderer={renderer}>
        <App
          collectionDir={dir}
          mode="collection"
          envList={[]}
          initialSettings={{ cookies: { enabled: false } }}
          systemProxy={{ bypass: [] }}
          keybinds={bindingDefaults()}
        />
      </RendererProvider>
    )
  }
  const render = await act(async () =>
    testRender(
      <KeymapProvider keymap={keymap}>
        <Harness />
      </KeymapProvider>,
      { width: 90, height: 26 },
    ),
  )
  await act(async () => modal.overlays.setImportCollectionVisible(true))
  return {
    dir,
    source,
    host,
    render,
    modal: () => modal,
    submit: async (source: string) => {
      const handle = modal.overlays.importCollectionRef.current!
      spyOn(handle, "confirm").mockReturnValue({
        source,
        destination: "current",
        parentDir: dir,
      })
      await act(async () => modal.importCollectionActions.confirm())
    },
    // Waits for the preview, then imports it.
    importPreview: async () => {
      await waitForHookState(
        render,
        () =>
          modal.overlays.importPreview !== null &&
          modal.overlays.importCollectionPending === false,
      )
      await act(async () => modal.importCollectionActions.confirm())
    },
    close: async () => {
      await act(async () => render.renderer.destroy())
      configSpy.mockRestore()
      overlaySpy.mockRestore()
      cleanup()
      await rm(dir, { recursive: true, force: true })
    },
  }
}

it("keeps OpenAPI warnings visible and available after refreshing the current collection", async () => {
  const { source, host, render, modal, submit, importPreview, close } =
    await openImportDialog({
      openapi: "3.1.0",
      paths: {
        "/pets": {
          get: { summary: "List pets", parameters: [{ $ref: "./missing" }] },
        },
      },
    })
  try {
    await submit(source)
    await importPreview()
    await waitForHookState(
      render,
      () => modal().overlays.activeOverlay === "notification",
    )
    await act(async () =>
      render.waitForFrame((frame) => frame.includes("GET /pets")),
    )
    expect(modal().overlays.activeOverlay).toBe("notification")
    expect(takeToastMessage()).toContain("parameters")
    await act(async () => host.press("escape"))
    await waitForHookState(
      render,
      () => modal().selectedRequest?.name === "List pets",
    )
    await act(async () =>
      render.waitForFrame((frame) => frame.includes("List pets")),
    )
    expect(modal().overlays.notificationMessage).toBeNull()
  } finally {
    await close()
  }
})

it("cancels a URL download on close, then downloads and imports the same URL", async () => {
  const { dir, host, render, modal, submit, importPreview, close } =
    await openImportDialog()
  const importSpy = spyOn(collectionImport, "planCollectionImport")
  // The import settles on network events, so wait for it inside act().
  const settled = () =>
    act(async () => {
      await Promise.allSettled([importSpy.mock.results.at(-1)!.value])
    })
  const started = Promise.withResolvers<void>()
  const aborted = Promise.withResolvers<void>()
  let requests = 0
  const server = Bun.serve({
    port: 0,
    fetch(request) {
      requests++
      if (new URL(request.url).pathname === "/missing")
        return new Response(null, { status: 404 })
      if (requests > 1)
        return Response.json({
          openapi: "3.0.3",
          paths: { "/pets": { get: { summary: "List pets" } } },
        })
      request.signal.addEventListener("abort", () => aborted.resolve())
      started.resolve()
      return new Promise<Response>(() => {})
    },
  })
  const source = `http://user:hunter2@localhost:${server.port}/api.json`
  try {
    // Leaving "@/" in the field would open a completion menu that takes Esc.
    await act(async () => render.mockInput.typeText(source))
    await submit(source)
    await act(async () => started.promise)
    await render.renderOnce()
    expect(render.captureCharFrame()).toContain("downloading...")
    await act(async () => host.press("escape"))
    await settled()
    await act(async () => aborted.promise)
    await waitForHookState(
      render,
      () => modal().overlays.importCollectionPending === false,
    )
    expect(modal().overlays.importCollectionVisible).toBe(false)
    // Hidden entries are the app's own state, saved at any time.
    const files = readdirSync(dir).filter((name) => !name.startsWith("."))
    expect(files).toEqual(["settings.yml"])

    await act(async () => modal().overlays.setImportCollectionVisible(true))
    await submit(source.replace("api.json", "missing?token=sekret"))
    await settled()
    await act(async () =>
      render.waitForFrame((frame) => frame.includes("HTTP 404")),
    )
    expect(render.captureCharFrame()).not.toMatch(/hunter2|sekret/)
    expect(modal().overlays.importCollectionVisible).toBe(true)

    await submit(source)
    await settled()
    await importPreview()
    await waitForHookState(
      render,
      () => modal().selectedRequest?.name === "List pets",
    )
    expect(modal().overlays.importCollectionVisible).toBe(false)
    // Cancelled, missing, then one download shared by preview and import.
    expect(requests).toBe(3)
  } finally {
    importSpy.mockRestore()
    await close()
    await server.stop(true)
  }
})

it("previews before writing, goes back with the fields intact, and blocks conflicts", async () => {
  const { source, host, render, modal, close } = await openImportDialog({
    openapi: "3.0.3",
    info: { title: "Pets" },
    paths: {
      "/pets": {
        get: { summary: "List pets", callbacks: { done: {} } },
        trace: {},
      },
    },
  })
  const parent = await mkdtemp(join(tmpdir(), "noodle-import-parent-"))
  const preview = () =>
    waitForHookState(
      render,
      () =>
        modal().overlays.importPreview !== null &&
        modal().overlays.importCollectionPending === false,
    )
  const press = (name: string, ctrl = false) =>
    act(async () => host.press(name, { ctrl }))
  const values = () => modal().overlays.importCollectionRef.current!.confirm()
  try {
    // The path completion menu would otherwise take the first keys.
    await act(async () => render.mockInput.pressBackspace())
    await act(async () => render.mockInput.pressBackspace())
    await act(async () => render.mockInput.typeText(source))
    await press("tab")
    await press("tab")
    await act(async () => {
      const { length } = modal().importCollectionInitialParent
      for (let index = 0; index < length; index++)
        render.mockInput.pressBackspace()
    })
    await act(async () => render.mockInput.typeText(parent))
    await press("s", true)
    await preview()
    await render.renderOnce()
    const frame = render.captureCharFrame()
    expect(frame).toContain("Import Preview")
    expect(frame).toContain("Format: OpenAPI")
    expect(frame).toContain("1 request, 0 folders, 0 environments, 2 warnings")
    expect(frame).toContain("1 skipped item")
    expect(frame).toContain("TRACE /pets")
    expect(readdirSync(parent)).toEqual([])

    await press("escape")
    await render.renderOnce()
    expect(modal().overlays.importCollectionVisible).toBe(true)
    expect(render.captureCharFrame()).toContain("Import Collection")
    expect(values()).toEqual({ source, destination: "new", parentDir: parent })

    await mkdir(join(parent, "pets"))
    await press("s", true)
    await preview()
    await render.renderOnce()
    expect(render.captureCharFrame()).toContain("import target already exists")
    await press("s", true)
    expect(modal().overlays.importPreview).not.toBeNull()
    expect(readdirSync(join(parent, "pets"))).toEqual([])

    await press("escape")
    await rm(join(parent, "pets"), { recursive: true })
    await press("s", true)
    await preview()
    await press("s", true)
    await waitForHookState(
      render,
      () => modal().overlays.activeOverlay === "notification",
    )
    expect(takeToastMessage()).toContain("Imported 1 request, 0 folders")
    expect(readdirSync(join(parent, "pets"))).toContain("get-pets.yml")
    await press("escape")
    await waitForHookState(
      render,
      () => modal().overlays.activeOverlay === "import-open-confirm",
    )
  } finally {
    await close()
    await rm(parent, { recursive: true, force: true })
  }
})
