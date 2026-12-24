import { describe, expect, it } from "bun:test"
import { act, createRef, useState } from "react"
import { createTestRender } from "../testRender"
import { KeymapProvider } from "@opentui/keymap/react"
import { MouseButtons } from "@opentui/core/testing"
import { ThemeProvider } from "../../src/ui/theme"
import {
  ImportCollectionOverlay,
  type ImportCollectionOverlayHandle,
} from "../../src/ui/overlays/ImportCollectionOverlay"
import { setupKeymap } from "./_helpers"

const testRender = createTestRender()

describe("ImportCollectionOverlay", () => {
  it("defaults to a new collection and exposes supported formats", async () => {
    const { keymap, cleanup } = setupKeymap()
    const ref = createRef<ImportCollectionOverlayHandle>()
    const render = await testRender(
      <KeymapProvider keymap={keymap}>
        <ThemeProvider activeIndex={0} previewIndex={null}>
          <ImportCollectionOverlay
            visible
            ref={ref}
            initialParentDir="/collections"
          />
        </ThemeProvider>
      </KeymapProvider>,
      { width: 90, height: 24 },
    )
    await render.renderOnce()

    const frame = render.captureCharFrame()
    expect(frame).toContain("Import Collection")
    expect(frame).toContain("New collection")
    expect(frame).toContain("Parent Folder")
    expect(frame).toContain("OpenAPI 3, Swagger 2, Postman, and Insomnia")
    let values: ReturnType<ImportCollectionOverlayHandle["confirm"]>
    act(() => {
      values = ref.current?.confirm() ?? null
    })
    expect(values!).toEqual({
      source: "@/",
      destination: "new",
      parentDir: "/collections",
    })
    act(() => render.renderer.destroy())
    cleanup()
  })

  it("switches to the current collection and hides the parent field", async () => {
    const { keymap, host, cleanup } = setupKeymap()
    const ref = createRef<ImportCollectionOverlayHandle>()
    const render = await testRender(
      <KeymapProvider keymap={keymap}>
        <ThemeProvider activeIndex={0} previewIndex={null}>
          <ImportCollectionOverlay
            visible
            ref={ref}
            initialParentDir="/collections"
          />
        </ThemeProvider>
      </KeymapProvider>,
      { width: 90, height: 24 },
    )
    await render.renderOnce()
    act(() => ref.current?.cycleFocus(1))
    act(() => host.press("return"))
    act(() => host.press("down"))
    act(() => host.press("return"))
    await render.renderOnce()

    expect(render.captureCharFrame()).not.toContain("Parent Folder")
    let values: ReturnType<ImportCollectionOverlayHandle["confirm"]>
    act(() => {
      values = ref.current?.confirm() ?? null
    })
    expect(values!).toEqual({
      source: "@/",
      destination: "current",
      parentDir: "/collections",
    })
    act(() => render.renderer.destroy())
    cleanup()
  })

  it("renders pending state and external errors inline", async () => {
    const { keymap, cleanup } = setupKeymap()
    const ref = createRef<ImportCollectionOverlayHandle>()
    let closeCount = 0
    const render = await testRender(
      <KeymapProvider keymap={keymap}>
        <ThemeProvider activeIndex={0} previewIndex={null}>
          <ImportCollectionOverlay
            visible
            pending
            ref={ref}
            initialParentDir="/collections"
            onClose={() => closeCount++}
          />
        </ThemeProvider>
      </KeymapProvider>,
      { width: 90, height: 24 },
    )
    act(() => ref.current?.setError("import target already exists"))
    await render.renderOnce()

    const frame = render.captureCharFrame()
    expect(frame).toContain("importing...")
    expect(frame).toContain("import target already exists")
    await act(async () => {
      await render.mockMouse.click(0, 0, MouseButtons.LEFT)
    })
    expect(closeCount).toBe(0)
    act(() => render.renderer.destroy())
    cleanup()
  })

  it("accepts a URL without file completion and can be closed while downloading", async () => {
    const { keymap, cleanup } = setupKeymap()
    const ref = createRef<ImportCollectionOverlayHandle>()
    let closeCount = 0
    let setPending!: (pending: false | "downloading") => void
    function Harness() {
      const [pending, set] = useState<false | "downloading">(false)
      setPending = set
      return (
        <ImportCollectionOverlay
          visible
          pending={pending}
          ref={ref}
          initialParentDir="/collections"
          onClose={() => closeCount++}
        />
      )
    }
    const render = await testRender(
      <KeymapProvider keymap={keymap}>
        <ThemeProvider activeIndex={0} previewIndex={null}>
          <Harness />
        </ThemeProvider>
      </KeymapProvider>,
      { width: 90, height: 24 },
    )
    await render.renderOnce()
    expect(render.captureCharFrame()).toContain("Source File or URL")
    const url = "https://api.test/openapi.json"
    // The field starts as "@/", which a pasted URL lands behind.
    await act(async () => render.mockInput.pressBackspace())
    await act(async () => render.mockInput.typeText(url))
    await render.renderOnce()
    const frame = render.captureCharFrame()
    expect(frame).toContain(url)
    expect(frame).not.toMatch(/Loading|No matching paths|Folder unavailable/)
    let values: ReturnType<ImportCollectionOverlayHandle["confirm"]>
    act(() => {
      values = ref.current?.confirm() ?? null
    })
    expect(values!.source).toBe(url)

    act(() => setPending("downloading"))
    await render.renderOnce()
    expect(render.captureCharFrame()).toContain("downloading...")
    expect(render.captureCharFrame()).toContain("esc cancel")
    const rows = render.captureCharFrame().split("\n")
    const row = rows.findIndex((line) => line.includes("/collections"))
    await act(async () => {
      await render.mockMouse.click(
        rows[row]!.indexOf("/collections"),
        row,
        MouseButtons.LEFT,
      )
    })
    await act(async () => render.mockInput.typeText("/edited"))
    await render.renderOnce()
    expect(render.captureCharFrame()).not.toContain("edited")
    // After a failed download the clicked field takes input again.
    act(() => setPending(false))
    await act(async () => render.mockInput.typeText("X"))
    await render.renderOnce()
    expect(render.captureCharFrame()).toMatch(/X\/collections|\/collectionsX/)
    act(() => setPending("downloading"))
    await act(async () => {
      await render.mockMouse.click(0, 0, MouseButtons.LEFT)
    })
    expect(closeCount).toBe(1)
    act(() => render.renderer.destroy())
    cleanup()
  })
})
