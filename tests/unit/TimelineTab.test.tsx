import { afterEach, describe, expect, it, jest } from "bun:test"
import { act, useState } from "react"
import { RGBA, ScrollBoxRenderable } from "@opentui/core"
import { MouseButtons } from "@opentui/core/testing"
import { createTestRender } from "../testRender"
import { KeymapProvider } from "@opentui/keymap/react"
import { ThemeProvider, THEMES } from "../../src/ui/theme"
import { TimelineTab } from "../../src/ui/timeline/TimelineTab"
import type { TimelineEntry } from "../../src/schema"
import { setupKeymap } from "./_helpers"

const testRender = createTestRender()

afterEach(() => jest.useRealTimers())

function makeEntry(id: string): TimelineEntry {
  return {
    timestamp: Number(id),
    request: {
      id,
      name: id,
      method: "GET",
      url: `https://example.com/${id}/${"segment/".repeat(12)}`,
      headers: {},
      params: [],
    },
  }
}

async function renderTimeline(
  entries: TimelineEntry[],
  focused: boolean,
  onOpenEntry: (entry: TimelineEntry) => void,
  width = 80,
) {
  const { keymap, cleanup } = setupKeymap()
  ;(
    keymap as unknown as { setData: (key: string, value: string) => void }
  ).setData("app.overlay", "none")
  if (entries.length > 0) jest.useFakeTimers()
  const render = await testRender(
    <KeymapProvider keymap={keymap}>
      <ThemeProvider activeIndex={0} previewIndex={null}>
        <TimelineTab
          entries={entries}
          focused={focused}
          onOpenEntry={onOpenEntry}
        />
      </ThemeProvider>
    </KeymapProvider>,
    { width, height: 20 },
  )
  await act(async () => {
    await render.renderOnce()
  })
  if (entries.length > 0) {
    await act(async () => {
      jest.runAllTimers()
    })
    jest.useRealTimers()
    await act(async () => {
      await render.renderOnce()
    })
    await render.waitForFrame((frame) => frame.includes("…"))
  }
  await act(async () => {
    await render.renderOnce()
  })
  return { ...render, cleanup }
}

describe("TimelineTab", () => {
  it("renders empty state", async () => {
    const { renderOnce, captureCharFrame, cleanup } = await renderTimeline(
      [],
      true,
      () => {},
    )
    await renderOnce()
    expect(captureCharFrame()).toContain("No timeline entries yet")
    cleanup()
  })

  it("fits TTFB and sizes to the row width", async () => {
    const response = {
      status: 200,
      statusText: "OK",
      headers: {},
      timeMs: 130,
      size: 4300,
    }
    const current = {
      ...makeEntry("1"),
      response: {
        ...response,
        timings: { ttfbMs: 85, downloadMs: 40 },
        transfer: { wireBytes: 1126, decodedBytes: 4300, encoding: "gzip" },
      },
    }
    const older = { ...makeEntry("2"), response }
    const failed = {
      ...makeEntry("3"),
      error: { message: "requests.send: fetch failed" },
    }
    const rows = async (width: number) => {
      const { captureCharFrame, cleanup } = await renderTimeline(
        [current, older, failed],
        true,
        () => {},
        width,
      )
      const lines = captureCharFrame().split("\n")
      cleanup()
      return lines
    }
    const wide = await rows(120)
    expect(wide[0]).toContain("TTFB 85ms  1.1KB→4.2KB  130ms")
    expect(wide[1]).toContain("4.2KB  130ms")
    expect(wide[1]).not.toMatch(/TTFB|→/)
    expect(wide[2]).toContain("ERR")
    expect(wide[2]).not.toMatch(/TTFB|KB/)
    const medium = await rows(80)
    expect(medium[0]).toContain("TTFB 85ms  130ms")
    expect(medium[0]).not.toContain("KB")
    const narrow = await rows(60)
    expect(narrow[0]).toContain("130ms")
    expect(narrow[0]).not.toMatch(/TTFB|KB/)
  })

  it("aligns the right side of all rows in columns", async () => {
    const send = (
      id: string,
      envName: string | undefined,
      timeMs: number,
      ttfbMs?: number,
    ): TimelineEntry => ({
      ...makeEntry(id),
      timestamp: Date.now() - timeMs * 60_000,
      envName,
      response: {
        status: 200,
        statusText: "OK",
        headers: {},
        timeMs,
        size: timeMs * 10,
        ...(ttfbMs && { timings: { ttfbMs, downloadMs: 1 } }),
      },
    })
    const { captureCharFrame, cleanup } = await renderTimeline(
      [
        send("1", "development", 13, 12),
        send("2", "qa", 3, 2),
        { ...send("3", undefined, 5), cancelled: true },
        {
          ...makeEntry("4"),
          timestamp: Date.now() - 120_000,
          envName: "qa",
          error: { message: "fetch failed" },
        },
      ],
      true,
      () => {},
      120,
    )
    const rows = captureCharFrame()
      .split("\n")
      .slice(0, 4)
      .map((row) => row.slice(row.indexOf("…") + 1).trimEnd())
    const width = Math.max(...rows.map((row) => row.length))
    expect(rows.map((row) => row.padStart(width))).toEqual(
      [
        " development  TTFB 12ms  130B       13ms  13m",
        " qa           TTFB  2ms   30B        3ms   3m",
        " -                    -   50B  cancelled   5m",
        " qa                   -     -          -   2m",
      ].map((row) => row.padStart(width)),
    )
    cleanup()
  })

  it("measures wide-character URLs in columns", async () => {
    const entry = makeEntry("1")
    entry.request.url = "https://example.com/検索/商品一覧/東京都千代田区"
    entry.response = {
      status: 200,
      statusText: "OK",
      headers: {},
      timeMs: 130,
      size: 4300,
      timings: { ttfbMs: 85, downloadMs: 40 },
      transfer: { wireBytes: 1126, decodedBytes: 4300, encoding: "gzip" },
    }
    const row = async (width: number) => {
      const { captureCharFrame, cleanup } = await renderTimeline(
        [entry, makeEntry("2")],
        true,
        () => {},
        width,
      )
      const line = captureCharFrame().split("\n")[0]!
      cleanup()
      return line
    }
    const wide = await row(110)
    expect(wide).toContain("東京都千代田区")
    expect(wide).toContain("1.1KB→4.2KB")
    // Metrics never touch the URL, and a cut URL is marked.
    expect(await row(90)).toMatch(/(東京都千代田区|…) +TTFB/)
    expect(await row(50)).toMatch(/… *130ms/)
  })

  it("shows assertion status in timeline rows", async () => {
    const passing = makeEntry("1")
    passing.assertions = {
      evaluated: true,
      results: [
        {
          expression: "status",
          operator: "equals",
          expected: 200,
          actual: 200,
          passed: true,
          message: "Assertion passed",
        },
      ],
    }
    const failing = makeEntry("2")
    failing.assertions = {
      evaluated: true,
      results: [
        {
          expression: "status",
          operator: "equals",
          expected: 200,
          actual: 500,
          passed: false,
          message: "Expected values to be equal",
        },
      ],
    }
    const { captureCharFrame, cleanup } = await renderTimeline(
      [passing, failing],
      true,
      () => {},
    )
    expect(captureCharFrame()).toContain("✓")
    expect(captureCharFrame()).toContain("✗")
    cleanup()
  })

  it("opens entry selected after navigation", async () => {
    const entries = [makeEntry("1"), makeEntry("2"), makeEntry("3")]
    let opened: TimelineEntry | undefined
    const { renderOnce, mockInput, cleanup } = await renderTimeline(
      entries,
      true,
      (entry) => {
        opened = entry
      },
    )
    await renderOnce()
    await act(async () => mockInput.pressKey("ARROW_DOWN"))
    await renderOnce()
    await act(async () => mockInput.pressKey("RETURN"))
    await renderOnce()
    expect(opened?.request.id).toBe("2")
    cleanup()
  })

  it("opens an entry on left click", async () => {
    const entries = [makeEntry("1"), makeEntry("2")]
    let opened: TimelineEntry | undefined
    const { renderOnce, mockMouse, cleanup } = await renderTimeline(
      entries,
      true,
      (entry) => {
        opened = entry
      },
    )
    await renderOnce()
    await act(async () => {
      await mockMouse.click(2, 0, MouseButtons.LEFT)
    })
    expect(opened?.request.id).toBe("1")
    cleanup()
  })

  it("wraps upward from first entry to last", async () => {
    const entries = [makeEntry("1"), makeEntry("2"), makeEntry("3")]
    let opened: TimelineEntry | undefined
    const { renderOnce, mockInput, cleanup } = await renderTimeline(
      entries,
      true,
      (entry) => {
        opened = entry
      },
    )
    await renderOnce()
    await act(async () => mockInput.pressKey("ARROW_UP"))
    await renderOnce()
    await act(async () => mockInput.pressKey("RETURN"))
    await renderOnce()
    expect(opened?.request.id).toBe("3")
    cleanup()
  })

  it("jumps by page and to both ends", async () => {
    const entries = Array.from({ length: 40 }, (_, i) => makeEntry(String(i)))
    let opened: string | undefined
    const h = await renderTimeline(entries, true, (entry) => {
      opened = entry.request.id
    })
    const openAfter = async (key: string) => {
      await act(async () => h.mockInput.pressKey(key))
      await act(async () => h.mockInput.pressKey("RETURN"))
      await act(async () => h.renderOnce())
      return opened
    }
    expect(await openAfter("END")).toBe("39")
    expect(h.captureCharFrame()).toContain("example.com/39/")
    expect(await openAfter("\x1b[5~")).toBe("20")
    expect(await openAfter("HOME")).toBe("0")
    expect(await openAfter("\x1b[6~")).toBe("19")
    h.cleanup()
  })

  it("selects a new entry when the history limit keeps the count", async () => {
    const { keymap, cleanup } = setupKeymap()
    let update = (_entries: TimelineEntry[]) => {}
    let opened: string | undefined
    const first = [makeEntry("2"), makeEntry("1")]
    function Harness() {
      const [entries, setEntries] = useState(first)
      update = setEntries
      return (
        <KeymapProvider keymap={keymap}>
          <ThemeProvider activeIndex={0} previewIndex={null}>
            <TimelineTab
              entries={entries}
              focused
              onOpenEntry={(entry) => {
                opened = entry.request.id
              }}
            />
          </ThemeProvider>
        </KeymapProvider>
      )
    }
    keymap.setData("app.overlay", "none")
    const h = await act(async () =>
      testRender(<Harness />, { width: 80, height: 10 }),
    )
    await act(async () => h.mockInput.pressKey("ARROW_DOWN"))
    await act(async () => update([makeEntry("3"), makeEntry("2")]))
    await act(async () => h.mockInput.pressKey("RETURN"))
    expect(opened).toBe("3")
    cleanup()
    act(() => h.renderer.destroy())
  })

  it("follows its own width and marks failed tests and methods", async () => {
    const response = {
      status: 200,
      statusText: "OK",
      headers: {},
      timeMs: 130,
      size: 17,
    }
    const entry: TimelineEntry = {
      ...makeEntry("1"),
      envName: "staging",
      ok: false,
      request: { ...makeEntry("1").request, method: "OPTIONS" },
      response,
      tests: {
        evaluated: true,
        logs: [],
        results: [{ name: "a", passed: false, message: "", durationMs: 1 }],
      },
    }
    const { keymap, cleanup } = setupKeymap()
    let resize = (_width: number) => {}
    function Harness() {
      const [width, setWidth] = useState(120)
      resize = setWidth
      return (
        <KeymapProvider keymap={keymap}>
          <ThemeProvider activeIndex={0} previewIndex={null}>
            <box style={{ width, height: 10 }}>
              <TimelineTab entries={[entry]} focused={false} />
            </box>
          </ThemeProvider>
        </KeymapProvider>
      )
    }
    const h = await act(async () =>
      testRender(<Harness />, { width: 120, height: 10 }),
    )
    const row = async () => {
      await act(async () => h.renderOnce())
      await act(async () => h.renderOnce())
      return h.captureCharFrame().split("\n")[0]!.trimEnd()
    }
    expect(await row()).toMatch(/OPTIONS 200 ✗ https.*… staging  17B  130ms/)
    await act(async () => resize(45))
    const narrow = await row()
    expect(narrow.length).toBeLessThanOrEqual(45)
    expect(narrow).toMatch(/OPTIONS 200 ✗ https.*… 130ms/)
    cleanup()
    act(() => h.renderer.destroy())
  })

  it("ignores navigation when unfocused", async () => {
    const entries = [makeEntry("1"), makeEntry("2")]
    let opened: TimelineEntry | undefined
    const { renderOnce, mockInput, cleanup } = await renderTimeline(
      entries,
      false,
      (entry) => {
        opened = entry
      },
    )
    await renderOnce()
    await act(async () => mockInput.pressKey("ARROW_DOWN"))
    await renderOnce()
    await act(async () => mockInput.pressKey("RETURN"))
    await renderOnce()
    expect(opened).toBeUndefined()
    cleanup()
  })

  it("shows a themed scrollbar when entries overflow", async () => {
    const entries = Array.from({ length: 30 }, (_, i) => makeEntry(String(i)))
    const { renderer, renderOnce, cleanup } = await renderTimeline(
      entries,
      true,
      () => {},
    )
    await renderOnce()
    await renderOnce()

    const scrollbox = renderer.root.findDescendantById("timeline-tab-scrollbox")
    expect(scrollbox).toBeInstanceOf(ScrollBoxRenderable)
    const scrollbar = (scrollbox as ScrollBoxRenderable).verticalScrollBar
    expect(scrollbar.visible).toBe(true)
    expect(
      scrollbar
        ._native()
        .backgroundColor.equals(RGBA.fromHex(THEMES[0]!.background)),
    ).toBe(true)
    expect(
      scrollbar
        ._native()
        .foregroundColor.equals(RGBA.fromHex(THEMES[0]!.borderActive)),
    ).toBe(true)
    cleanup()
  })
})
