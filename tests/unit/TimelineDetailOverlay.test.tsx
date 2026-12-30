import { describe, expect, it, spyOn } from "bun:test"
import { act, useState, type ComponentProps } from "react"
import { extend } from "@opentui/react"
import { createTestRender } from "../testRender"
import { KeymapProvider } from "@opentui/keymap/react"
import { addDefaultParsers } from "@opentui/core"
import { MouseButtons } from "@opentui/core/testing"
import { ThemeProvider } from "../../src/ui/theme"
import {
  TimelineDetailOverlay,
  formatHeaderGroups,
} from "../../src/ui/overlays/TimelineDetailOverlay"
import type { TimelineEntry } from "../../src/schema"
import { getHighlightCount, setupKeymap } from "./_helpers"
import {
  CodeEditorRenderable,
  CodeEditorScrollBarRenderable,
} from "../../src/ui/editor/CodeEditor"
import { codeEditorParsers } from "../../src/ui/editor/codeEditorParsers"

extend({
  "code-editor": CodeEditorRenderable,
  "code-editor-scrollbar": CodeEditorScrollBarRenderable,
})
addDefaultParsers([...codeEditorParsers])

const testRender = createTestRender()

function makeEntry(over: Partial<TimelineEntry> = {}): TimelineEntry {
  return {
    timestamp: 1,
    request: {
      id: "request-1",
      name: "Test request",
      method: "GET",
      url: "https://example.com",
      headers: {},
      params: [],
    },
    ...over,
  }
}

async function renderOverlay(
  entry: TimelineEntry,
  onClose: () => void,
  visible = true,
  actions: Partial<ComponentProps<typeof TimelineDetailOverlay>> = {},
) {
  const { keymap, host, cleanup } = setupKeymap()
  ;(
    keymap as unknown as { setData: (key: string, value: string) => void }
  ).setData("app.overlay", "none")
  const render = await act(async () =>
    testRender(
      <KeymapProvider keymap={keymap}>
        <ThemeProvider activeIndex={0} previewIndex={null}>
          <TimelineDetailOverlay
            visible={visible}
            entry={entry}
            onClose={onClose}
            {...actions}
          />
        </ThemeProvider>
      </KeymapProvider>,
      { width: 80, height: 30 },
    ),
  )
  return {
    ...render,
    cleanup: () => {
      cleanup()
      act(() => {
        render.renderer.destroy()
      })
    },
    keymap,
    host,
  }
}

const okResponse = {
  status: 200,
  statusText: "OK",
  headers: {},
  timeMs: 1,
  size: 5,
}

describe("TimelineDetailOverlay", () => {
  it("scrolls a long URL and many headers with the keyboard", async () => {
    const url = `https://example.com/?${"filter=value&".repeat(40)}last=1`
    const headers = Object.fromEntries(
      Array.from({ length: 30 }, (_, i) => [
        `x-header-${i}`,
        { value: "v", enabled: true },
      ]),
    )
    const h = await renderOverlay(
      makeEntry({
        envName: "staging",
        request: { ...makeEntry().request, url, headers, body: '{"a":1}' },
      }),
      () => {},
    )
    const press = async (key: string) => {
      await act(async () => h.host.press(key))
      await act(async () => h.renderOnce())
      return h.captureCharFrame()
    }
    await act(async () => h.renderOnce())
    await act(async () => h.renderOnce())
    const first = h.captureCharFrame()
    // The long URL leaves room for everything below it.
    for (const text of ["· staging", "No response", "e export", "tab url"])
      expect(first).toContain(text)
    expect(first).not.toContain("last=1")
    await press("tab")
    expect(await press("end")).toContain("last=1")
    expect(await press("tab")).toContain("tab url")
    await press("right")
    expect(await press("right")).toContain("x-header-0")
    const scrolled = await press("end")
    expect(scrolled).toContain("x-header-29")
    expect(scrolled).not.toContain("x-header-0")
    h.cleanup()
  })

  it("shows the start of a scrolled URL again when the terminal grows", async () => {
    const url = `https://example.com/?${"filter=value&".repeat(11)}`
    const h = await renderOverlay(
      makeEntry({ request: { ...makeEntry().request, url } }),
      () => {},
    )
    await act(async () => h.resize(80, 24))
    await act(async () => h.renderOnce())
    await act(async () => h.host.press("tab"))
    await act(async () => h.host.press("end"))
    await act(async () => h.renderOnce())
    expect(h.captureCharFrame()).not.toContain("GET https://")
    await act(async () => h.resize(80, 40))
    await act(async () => h.renderOnce())
    await act(async () => h.renderOnce())
    expect(h.captureCharFrame()).toContain("GET https://")
    h.cleanup()
  })

  it("explains a failed check that history does not save", async () => {
    const assertions = {
      evaluated: true,
      results: [
        {
          expression: "status",
          operator: "equals" as const,
          expected: 200,
          actual: 200,
          passed: true,
          message: "Assertion passed",
        },
      ],
    }
    for (const saved of [{}, { assertions }]) {
      const h = await renderOverlay(
        makeEntry({ ok: false, response: okResponse, ...saved }),
        () => {},
      )
      await act(async () => h.renderOnce())
      expect(h.captureCharFrame()).toContain("Results ✗")
      for (let i = 0; i < 3; i++) await act(async () => h.host.press("right"))
      await act(async () => h.renderOnce())
      expect(h.captureCharFrame()).toContain(
        "A check failed that history does not save",
      )
      h.cleanup()
    }
  })

  it("keeps the root open when it folds XML with a prolog", async () => {
    const h = await renderOverlay(
      makeEntry({
        response: {
          ...okResponse,
          headers: { "content-type": "application/xml" },
          body: '<?xml version="1.0"?>\n<root>\n  <item>\n    <id>1</id>\n  </item>\n</root>',
        },
      }),
      () => {},
    )
    await act(async () => h.waitForFrame((frame) => frame.includes("▼")))
    await act(async () => h.host.press("f"))
    await act(async () => h.renderOnce())
    const frame = h.captureCharFrame()
    expect(frame).toContain("</root>")
    expect(frame).toMatch(/▶ +\d+ +<item>/)
    expect(frame).not.toContain("<id>")
    h.cleanup()
  })

  it("keeps a saved body when its active tab is clicked again", async () => {
    let loads = 0
    const h = await renderOverlay(
      makeEntry({
        response: {
          ...okResponse,
          bodyRef: { file: "a-response.gz", encoding: "gzip", size: 20_000 },
        },
      }),
      () => {},
      true,
      {
        onLoadBody: async () => {
          loads++
          return "saved sidecar body"
        },
      },
    )
    await act(async () => h.renderOnce())
    const rows = h.captureCharFrame().split("\n")
    const y = rows.findIndex((row) => row.includes("Response"))
    await act(async () =>
      h.mockMouse.click(rows[y]!.indexOf("Response"), y, MouseButtons.LEFT),
    )
    await act(async () => h.renderOnce())
    expect(h.captureCharFrame()).toContain("saved sidecar body")
    expect(loads).toBe(1)
    h.cleanup()
  })

  it("ignores shortcuts with modifiers and actions without content", async () => {
    const calls: string[] = []
    const h = await renderOverlay(
      makeEntry(),
      () => calls.push("close"),
      true,
      {
        onCopyHeaders: () => calls.push("headers"),
        onCopyBody: () => calls.push("body"),
        onExport: () => calls.push("export"),
        onStop: () => calls.push("stop"),
      },
    )
    await act(async () => h.renderOnce())
    expect(h.captureCharFrame()).toContain("No response")
    await act(async () => {
      h.host.press("e", { ctrl: true })
      h.host.press("s", { ctrl: true })
      h.host.press("h")
      h.host.press("b")
    })
    expect(calls).toEqual([])
    await act(async () => h.host.press("e"))
    expect(calls).toEqual(["export"])
    h.cleanup()
  })

  it("folds JSON and hides large values while copying the original", async () => {
    const copied: string[] = []
    const body = JSON.stringify({ image: "x".repeat(70_000), list: [1, 2] })
    const h = await renderOverlay(
      makeEntry({ response: { ...okResponse, body } }),
      () => {},
      true,
      { onCopyBody: (text) => copied.push(text) },
    )
    const press = async (key: string) => {
      await act(async () => h.host.press(key))
      await act(async () => h.renderOnce())
      return h.captureCharFrame()
    }
    // The editor finds the folds after its first frame.
    await act(async () => h.waitForFrame((frame) => frame.includes("▼")))
    const first = h.captureCharFrame()
    expect(first).toContain("1 large value shown as placeholder")
    expect(first).toContain("<string · 68.4KB>")
    expect(first).toContain("    1,")
    const folded = await press("f")
    expect(folded).toContain('"list": [')
    expect(folded).not.toContain("    1,")
    expect(await press("return")).toContain("Enter hides large values.")
    await press("b")
    expect(copied).toEqual([body])
    h.cleanup()
  })

  it("shows form fields and says when an older entry has none", async () => {
    const view = async (request: Partial<TimelineEntry["request"]>) => {
      const h = await renderOverlay(
        makeEntry({ request: { ...makeEntry().request, ...request } }),
        () => {},
      )
      await act(async () => h.host.press("right"))
      await act(async () => h.renderOnce())
      const frame = h.captureCharFrame()
      h.cleanup()
      return frame
    }
    const form = await view({
      bodyType: "multipart",
      formData: [
        { name: "title", value: "Report", enabled: true, type: "text" },
        { name: "doc", value: "@/a.pdf", enabled: true, type: "file" },
      ],
    })
    expect(form).toContain("title: Report")
    expect(form).toContain("doc: [file] @/a.pdf")
    const edited = [null, { name: "kept", value: "yes", type: "text" }]
    expect(
      await view({ bodyType: "multipart", formData: edited as never }),
    ).toContain("kept: yes")
    expect(await view({ bodyType: "binary", filePath: "./a.bin" })).toContain(
      "[file] ./a.bin",
    )
    expect(await view({ bodyType: "urlencoded" })).toContain(
      "Not saved in this history entry",
    )
  })

  it("shows a bounded retained body preview and labels truncated data", async () => {
    const h = await renderOverlay(
      makeEntry({
        response: {
          status: 200,
          statusText: "OK",
          headers: {},
          body: "preview",
          bodyTruncated: true,
          size: 8 * 1024 * 1024,
          timeMs: 1,
        },
      }),
      () => {},
    )
    await act(async () => h.renderOnce())
    expect(h.captureCharFrame()).toContain(
      "Body preview truncated: showing 7B of 8.0MB",
    )
    expect(h.captureCharFrame()).toContain("preview")
    expect(h.captureCharFrame()).not.toContain("over the 5.0MB render limit")
    h.cleanup()
  })

  it("shows stored timings and sizes, and omits them for older entries", async () => {
    const response = {
      status: 200,
      statusText: "OK",
      headers: {},
      body: "ok",
      timeMs: 130,
      size: 4300,
    }
    const network = [
      { timeMs: 1, type: "request" as const, message: "GET example.com" },
    ]
    const view = async (
      extra: Partial<NonNullable<TimelineEntry["response"]>>,
      tab: "response" | "network",
    ) => {
      const h = await renderOverlay(
        makeEntry({ response: { ...response, ...extra }, network }),
        () => {},
      )
      await act(async () => h.renderOnce())
      if (tab === "network") {
        await act(async () => h.host.press("left"))
        await act(async () => h.renderOnce())
        // The waterfall draws its bars after the panel is measured.
        await act(async () => h.renderOnce())
      }
      const text = h.captureCharFrame()
      h.cleanup()
      return text
    }
    const metrics = {
      timings: { ttfbMs: 85, downloadMs: 40, tlsMs: 20 },
      transfer: { wireBytes: 1126, decodedBytes: 4300, encoding: "br" },
    }
    expect(await view(metrics, "response")).toContain("1.1KB→4.2KB in 130ms")
    const current = await view(metrics, "network")
    expect(current).toContain("Time        130ms · TTFB 85ms")
    expect(current).toContain("Wire 1.1KB · Decoded 4.2KB · br 3.8:1")
    expect(current).toMatch(/TLS +20ms +─*━+─*/)
    expect(current).not.toMatch(/DNS|Connect|not available/)
    expect(await view({}, "response")).toContain("4.2KB in 130ms")
    const older = await view({}, "network")
    expect(older).toContain("GET example.com")
    expect(older).not.toMatch(/TTFB|Wire|not available/)
  })

  it("lists the user's headers before added ones, and only for the same request", async () => {
    const view = async (legs?: { status: number; ttfbMs: number }[]) => {
      const entry = makeEntry({
        response: {
          status: 200,
          statusText: "OK",
          headers: {},
          body: "",
          timeMs: 5,
          size: 0,
          timings: { ttfbMs: 4, downloadMs: 1, ...(legs && { legs }) },
          sentHeaders: {
            Accept: "*/*",
            "Accept-Encoding": "gzip",
            Connection: "keep-alive",
            Host: "api.example.com",
            "User-Agent": "Bun",
            "X-Mine": "1",
          },
        },
      })
      entry.request.headers = { "X-Mine": { value: "1", enabled: true } }
      const h = await renderOverlay(entry, () => {})
      for (let i = 0; i < 2; i++) await act(async () => h.host.press("right"))
      await act(async () => h.renderOnce())
      const text = h.captureCharFrame()
      h.cleanup()
      return text
    }
    expect(await view()).toMatch(/X-Mine +1[\s\S]+Accept +\*\/\*/)
    const redirected = await view([
      { status: 302, ttfbMs: 1 },
      { status: 200, ttfbMs: 3 },
    ])
    expect(redirected).toMatch(/X-Mine +1/)
    expect(redirected).not.toContain("*/*")
  })

  it("shows cancellation alongside a retained HTTP response", async () => {
    const h = await renderOverlay(
      makeEntry({
        cancelled: true,
        response: {
          status: 200,
          statusText: "OK",
          headers: {},
          body: "retained",
          timeMs: 5,
          size: 8,
        },
        error: { message: "Request cancelled" },
      }),
      () => {},
    )
    try {
      await act(async () => h.renderOnce())
      expect(h.captureCharFrame()).toContain("200 OK")
      expect(h.captureCharFrame()).toContain("Request cancelled")
      expect(h.captureCharFrame()).toContain("in 5ms · cancelled")
      expect(h.captureCharFrame()).not.toContain("ERR")
    } finally {
      h.cleanup()
    }
  })

  it("shows all Console levels without a toolbar inside Runner details", async () => {
    const h = await renderOverlay(makeEntry(), () => {}, true, {
      execution: {
        tests: {
          evaluated: true,
          results: [],
          logs: [
            { level: "info", message: "informational log" },
            { level: "warn", message: "warning log" },
          ],
        },
      },
    })
    h.keymap.setData("app.overlay", "timeline-detail")
    await act(async () => h.host.press("right"))
    await act(async () => h.host.press("right"))
    await act(async () => h.host.press("right"))
    await act(async () => h.host.press("right"))
    await h.renderOnce()
    expect(h.captureCharFrame()).toContain("informational log")
    expect(h.captureCharFrame()).toContain("warning log")
    expect(h.captureCharFrame()).not.toContain("All levels")
    expect(h.captureCharFrame()).not.toContain("Copy")
    h.cleanup()
  })

  it("uses XML highlighting for XML request and response bodies", async () => {
    const { renderer, renderOnce, host, cleanup } = await renderOverlay(
      makeEntry({
        request: {
          id: "request-1",
          name: "XML request",
          method: "POST",
          url: "https://example.com",
          headers: {
            "Content-Type": { value: "application/xml", enabled: true },
          },
          params: [],
          body: "<request><value>ok</value></request>",
        },
        response: {
          status: 200,
          statusText: "OK",
          headers: { "content-type": "application/soap+xml" },
          body: "<response><value>ok</value></response>",
          timeMs: 12,
          size: 39,
        },
      }),
      () => {},
    )

    await renderOnce()
    await act(async () => host.press("right"))
    await renderOnce()
    const requestEditor = renderer.root.findDescendantById(
      "timeline-body-editor",
    ) as CodeEditorRenderable
    expect(requestEditor.filetype).toBe("xml")
    await requestEditor.refreshHighlights()
    expect(getHighlightCount(requestEditor)).toBeGreaterThan(0)

    await act(async () => host.press("left"))
    await renderOnce()
    const responseEditor = renderer.root.findDescendantById(
      "timeline-body-editor",
    ) as CodeEditorRenderable
    expect(responseEditor.filetype).toBe("xml")
    await responseEditor.refreshHighlights()
    expect(getHighlightCount(responseEditor)).toBeGreaterThan(0)
    cleanup()
  })

  it("renders response details", async () => {
    const { renderOnce, captureCharFrame, cleanup } = await renderOverlay(
      makeEntry({
        response: {
          status: 200,
          statusText: "OK",
          headers: {},
          body: '{"ok":true}',
          timeMs: 12,
          size: 11,
        },
      }),
      () => {},
    )
    await renderOnce()
    const frame = captureCharFrame()
    expect(frame).toContain("200 OK")
    expect(frame).toContain("ok")
    cleanup()
  })

  it("renders persisted assertion rows and expandable details", async () => {
    const { renderOnce, captureCharFrame, host, renderer, mockMouse, cleanup } =
      await renderOverlay(
        makeEntry({
          assertions: {
            evaluated: true,
            results: [
              {
                expression: "status",
                operator: "equals",
                expected: 201,
                actual: 200,
                passed: false,
                message: "Expected values to be equal",
              },
            ],
          },
        }),
        () => {},
      )
    await renderOnce()
    await act(async () => host.press("right"))
    await act(async () => host.press("right"))
    await act(async () => host.press("right"))
    await renderOnce()
    const frame = captureCharFrame()
    expect(frame).toContain("Results")
    expect(frame).toContain("0 passed · 1 failed")
    expect(frame).toContain("FAIL")
    expect(frame).not.toContain("Expected 201")

    const assertionRow = renderer.root.findDescendantById(
      "response-assertion-0",
    )!
    await act(async () =>
      mockMouse.click(
        assertionRow.screenX + 3,
        assertionRow.screenY,
        MouseButtons.LEFT,
      ),
    )
    await renderOnce()
    const expanded = captureCharFrame()
    expect(expanded).toMatch(/Expected\s+201/)
    expect(expanded).toMatch(/Actual\s+200/)
    expect(expanded).toContain("Expected values to be equal")
    expect(expanded).not.toContain("Captures")
    cleanup()
  })

  it("renders historical pre/post results and expands logs and error locations", async () => {
    const { renderOnce, captureCharFrame, host, cleanup } = await renderOverlay(
      makeEntry({
        scripts: {
          evaluated: true,
          results: [
            {
              phase: "pre",
              scope: "request",
              sourceKind: "inline",
              success: true,
              durationMs: 3,
              logs: [{ level: "info", message: "ready [REDACTED]" }],
            },
            {
              phase: "post",
              scope: "request",
              sourceKind: "inline",
              success: false,
              durationMs: 5,
              logs: [],
              error: {
                name: "Error",
                message: "post failed",
                line: 2,
                column: 3,
              },
            },
          ],
        },
      }),
      () => {},
    )
    await renderOnce()
    expect(captureCharFrame()).toMatch(/Response\s+Request\s+Headers\s+Results/)
    await act(async () => host.press("right"))
    await act(async () => host.press("right"))
    await act(async () => host.press("right"))
    await renderOnce()
    expect(captureCharFrame()).toContain("Scripts Failed")
    expect(captureCharFrame()).toContain("Pre-request")
    expect(captureCharFrame()).toContain("Post-response")
    expect(captureCharFrame()).toContain("3ms, 1 log")
    expect(captureCharFrame()).not.toContain("ready [REDACTED]")

    await act(async () => host.press("return"))
    await renderOnce()
    expect(captureCharFrame()).toContain("ready [REDACTED]")
    await act(async () => host.press("down"))
    await act(async () => host.press("return"))
    await renderOnce()
    expect(captureCharFrame()).toContain("post failed")
    expect(captureCharFrame()).toContain("post-response.js:2:3")
    expect(captureCharFrame()).not.toContain("Captures")
    cleanup()
  })

  it("shows transient script-only results in Runner detail", async () => {
    const { renderOnce, captureCharFrame, host, cleanup } = await renderOverlay(
      makeEntry(),
      () => {},
      true,
      {
        execution: {
          scripts: {
            evaluated: true,
            results: [
              {
                phase: "pre",
                scope: "request",
                sourceKind: "inline",
                success: true,
                durationMs: 3,
                logs: [{ level: "info", message: "ready" }],
              },
            ],
          },
        },
        request: { scripts: { pre: 'console.info("ready")' } },
      },
    )

    await renderOnce()
    expect(captureCharFrame()).toMatch(/Results ✓\s+Console\s+Netw/)
    for (let i = 0; i < 3; i++) await act(async () => host.press("right"))
    await renderOnce()
    expect(captureCharFrame()).toContain("Pre-request")
    await act(async () => host.press("return"))
    await renderOnce()
    expect(captureCharFrame()).not.toContain("INFO ready")
    await act(async () => host.press("right"))
    await renderOnce()
    expect(captureCharFrame()).toMatch(/INFO\s+ready/)
    cleanup()
  })

  it("allows Results navigation while the timeline overlay is active", async () => {
    const { keymap, renderOnce, captureCharFrame, host, cleanup } =
      await renderOverlay(
        makeEntry({
          assertions: {
            evaluated: true,
            results: [
              {
                expression: "status",
                operator: "equals",
                expected: 201,
                actual: 200,
                passed: false,
                message: "Expected values to be equal",
              },
            ],
          },
        }),
        () => {},
      )
    await renderOnce()
    await act(async () => host.press("right"))
    await act(async () => host.press("right"))
    await act(async () => host.press("right"))
    await renderOnce()
    keymap.setData("app.overlay", "timeline-detail")
    await act(async () => host.press("return"))
    await renderOnce()

    expect(captureCharFrame()).toMatch(/Expected[ \t]+201/)
    cleanup()
  })

  it("scrolls persisted assertion details back to the summary", async () => {
    const { renderOnce, captureCharFrame, host, cleanup } = await renderOverlay(
      makeEntry({
        assertions: {
          evaluated: true,
          results: Array.from({ length: 20 }, (_, index) => ({
            expression: `body.value${index}`,
            operator: "exists" as const,
            actual: index,
            passed: true,
            message: "Assertion passed",
          })),
        },
      }),
      () => {},
    )
    await renderOnce()
    await act(async () => host.press("right"))
    await act(async () => host.press("right"))
    await act(async () => host.press("right"))
    await renderOnce()
    expect(captureCharFrame()).toContain("20 passed · 0 failed")
    await act(async () => host.press("end"))
    await renderOnce()
    expect(captureCharFrame()).toContain("body.value19")
    await act(async () => host.press("home"))
    await renderOnce()
    expect(captureCharFrame()).toContain("20 passed · 0 failed")
    cleanup()
  })

  it("scrolls persisted network activity", async () => {
    const { renderOnce, captureCharFrame, host, cleanup } = await renderOverlay(
      makeEntry({
        network: Array.from({ length: 12 }, (_, i) => ({
          timeMs: i,
          type: "request" as const,
          message: `event ${i}`,
        })),
      }),
      () => {},
    )
    await renderOnce()
    await act(async () => host.press("right"))
    await act(async () => host.press("right"))
    await act(async () => host.press("right"))
    await act(async () => host.press("right"))
    await renderOnce()
    expect(captureCharFrame()).toContain("Network")
    expect(captureCharFrame()).toContain("event 0")
    await act(async () => host.press("end"))
    await renderOnce()
    expect(captureCharFrame()).toContain("event 11")
    cleanup()
  })

  it("keeps a large body visible when scrolling past headers", async () => {
    const body = JSON.stringify(
      {
        data: Array.from({ length: 1_000 }, (_, i) => ({
          id: i,
          name: `item-${i}`,
        })),
      },
      null,
      2,
    )
    const { renderOnce, captureCharFrame, host, cleanup } = await renderOverlay(
      makeEntry({
        response: {
          status: 200,
          statusText: "OK",
          headers: Object.fromEntries(
            Array.from({ length: 12 }, (_, i) => [
              `x-header-${i}`,
              `value-${i}`,
            ]),
          ),
          body,
          timeMs: 12,
          size: body.length,
        },
      }),
      () => {},
    )
    await renderOnce()
    await act(async () => host.press("end"))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    await renderOnce()
    expect(captureCharFrame()).toContain('"name": "item-999"')
    cleanup()
  })

  it("requires an explicit view action for bodies larger than 5MB", async () => {
    const body = "x".repeat(5 * 1024 * 1024 + 1)
    const { renderOnce, captureCharFrame, cleanup } = await renderOverlay(
      makeEntry({
        response: {
          status: 200,
          statusText: "OK",
          headers: {},
          body,
          timeMs: 12,
          size: body.length,
        },
      }),
      () => {},
    )
    await renderOnce()
    expect(captureCharFrame()).toContain("over the 5.0MB render limit")
    cleanup()
  })

  it("measures an inline multibyte body in UTF-8 bytes for the 5MB guard", async () => {
    // 2 Mi characters, but 6 MiB of UTF-8.
    const body = "界".repeat(2 * 1024 * 1024)
    const { renderOnce, captureCharFrame, cleanup } = await renderOverlay(
      makeEntry({
        response: {
          status: 200,
          statusText: "OK",
          headers: {},
          body,
          timeMs: 12,
          size: Buffer.byteLength(body),
        },
      }),
      () => {},
    )
    await renderOnce()
    expect(captureCharFrame()).toContain("over the 5.0MB render limit")
    cleanup()
  })

  it("judges the guard by the sidecar when a small inline preview also exists", async () => {
    const size = 64 * 1024 * 1024
    const { renderOnce, captureCharFrame, cleanup } = await renderOverlay(
      makeEntry({
        response: {
          status: 200,
          statusText: "OK",
          headers: {},
          body: "short preview",
          bodyRef: { file: "big-response.gz", encoding: "gzip", size },
          timeMs: 12,
          size,
        },
      }),
      () => {},
    )
    await renderOnce()
    expect(captureCharFrame()).toContain("over the 5.0MB render limit")
    cleanup()
  })

  for (const body of [123, { a: 1 }, [1, 2]])
    it(`does not throw for a ${Array.isArray(body) ? "list" : typeof body} body from an edited timeline file`, async () => {
      const { renderOnce, captureCharFrame, cleanup } = await renderOverlay(
        makeEntry({
          response: {
            status: 200,
            statusText: "OK",
            headers: {},
            body: body as unknown as string,
            timeMs: 12,
            size: 3,
          },
        }),
        () => {},
      )
      await renderOnce()
      expect(captureCharFrame()).toContain("200")
      cleanup()
    })

  it("keeps the 5MB guard for a large truncated body held inline", async () => {
    const body = "x".repeat(5 * 1024 * 1024 + 1)
    const { renderOnce, captureCharFrame, cleanup } = await renderOverlay(
      makeEntry({
        response: {
          status: 200,
          statusText: "OK",
          headers: {},
          body,
          bodyTruncated: true,
          timeMs: 12,
          size: body.length,
        },
      }),
      () => {},
    )
    await renderOnce()
    expect(captureCharFrame()).toContain("over the 5.0MB render limit")
    cleanup()
  })

  it("keeps the 5MB guard for a truncated stream body in a sidecar", async () => {
    const size = 64 * 1024 * 1024
    const { renderOnce, captureCharFrame, cleanup } = await renderOverlay(
      makeEntry({
        response: {
          status: 200,
          statusText: "OK",
          headers: {},
          bodyRef: { file: "stream-response.gz", encoding: "gzip", size },
          bodyTruncated: true,
          timeMs: 12,
          size,
        },
      }),
      () => {},
    )
    await renderOnce()
    const text = captureCharFrame()
    expect(text).toContain("showing the first 64.0MB")
    expect(text).toContain("over the 5.0MB render limit")
    cleanup()
  })

  it("reuses line metadata for a 2.5 MB response body", async () => {
    const item = `{"id":1,"payload":"${"x".repeat(80)}"}`
    const body = `{"data":[${`${item},`.repeat(26_000)}${item}]}`
    const { renderer, renderOnce, cleanup } = await renderOverlay(
      makeEntry({
        response: {
          status: 200,
          statusText: "OK",
          headers: {},
          body,
          timeMs: 12,
          size: body.length,
        },
      }),
      () => {},
    )
    await renderOnce()

    const editor = renderer.root.findDescendantById(
      "timeline-body-editor",
    ) as CodeEditorRenderable
    await editor.refreshHighlights()
    const lineInfo = spyOn(editor.editorView, "getLogicalLineInfo")

    await renderOnce()
    await editor.refreshHighlights()
    expect(lineInfo).toHaveBeenCalledTimes(0)
    expect(editor.plainText.length).toBeGreaterThan(2.5 * 1024 * 1024)
    cleanup()
  })

  it("loads a sidecar body before copying or exporting it", async () => {
    const copied: string[] = []
    let exports = 0
    const { renderOnce, host, cleanup } = await renderOverlay(
      makeEntry({
        response: {
          status: 200,
          statusText: "OK",
          headers: {},
          bodyRef: {
            file: "entry-response.gz",
            encoding: "gzip",
            size: 20_000,
          },
          timeMs: 1,
          size: 20_000,
        },
      }),
      () => {},
      true,
      {
        onLoadBody: async () => "saved sidecar body",
        onCopyBody: (body) => copied.push(body),
        onExport: () => exports++,
      },
    )
    await renderOnce()
    await act(async () => {
      host.press("b")
      host.press("e")
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(copied).toEqual(["saved sidecar body"])
    expect(exports).toBe(1)
    cleanup()
  })

  it("exports bodyless timeline entry when export shortcut is pressed", async () => {
    let exported = false
    const { renderOnce, host, cleanup } = await renderOverlay(
      makeEntry({
        response: {
          status: 204,
          statusText: "No Content",
          headers: {},
          timeMs: 5,
          size: 0,
        },
      }),
      () => {},
      true,
      {
        onExport: () => {
          exported = true
        },
      },
    )
    await renderOnce()
    await act(async () => {
      host.press("e")
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
    expect(exported).toBe(true)
    cleanup()
  })

  it("renders error details", async () => {
    const { renderOnce, captureCharFrame, cleanup } = await renderOverlay(
      makeEntry({ error: { message: "Connection refused" } }),
      () => {},
    )
    await renderOnce()
    const frame = captureCharFrame()
    expect(frame).toContain("Connection refused")
    expect(frame).toContain("No response")
    cleanup()
  })

  it("opens on the response, below the request that was sent", async () => {
    const { renderOnce, captureCharFrame, cleanup } = await renderOverlay(
      makeEntry(),
      () => {},
    )
    await renderOnce()
    const frame = captureCharFrame()
    expect(frame).toContain("Test request")
    expect(frame).toContain("GET https://example.com")
    cleanup()
  })

  it("opens on the response with Results and Network drill-ins", async () => {
    let assertionEdits = 0
    let captureEdits = 0
    let closes = 0
    const { renderOnce, captureCharFrame, host, cleanup } = await renderOverlay(
      makeEntry({
        response: {
          status: 201,
          statusText: "Created",
          headers: {},
          body: '{"id":42}',
          timeMs: 12,
          size: 9,
        },
        network: [{ timeMs: 1, type: "request", message: "GET example.com" }],
      }),
      () => closes++,
      true,
      {
        execution: {
          assertions: {
            evaluated: true,
            results: [
              {
                expression: "status",
                operator: "equals",
                expected: 201,
                actual: 201,
                passed: true,
                message: "Assertion passed",
              },
            ],
          },
          captures: {
            evaluated: true,
            results: [
              {
                variable: "user_id",
                expression: "body.id",
                success: true,
                type: "number",
                value: 42,
              },
            ],
          },
        },
        request: {
          assertions: [
            { expression: "status", operator: "equals", value: 201 },
          ],
          captures: { user_id: { value: "body.id", enabled: true } },
        },
        showCaptures: true,
        captureLifetimeNote:
          "Available to later requests in this collection run.",
        warnings: ["Authorization token was refreshed"],
        onEditAssertions: () => assertionEdits++,
        onEditCaptures: () => captureEdits++,
      },
    )

    await renderOnce()
    const responseFrame = captureCharFrame()
    expect(responseFrame).toContain("201 Created")
    expect(responseFrame).toContain("Authorization token was refreshed")
    expect(responseFrame).toMatch(
      /Response\s+Request\s+Headers\s+Results ✓\s+Network/,
    )
    const responseLines = responseFrame.split("\n")
    const statusLine = responseLines.findIndex((line) =>
      line.includes("201 Created"),
    )
    const metadataLine = responseLines.findIndex((line) =>
      line.includes("9B in 12ms"),
    )
    expect(metadataLine).toBe(statusLine)
    for (let i = 0; i < 3; i++) await act(async () => host.press("right"))
    await renderOnce()
    const results = captureCharFrame()
    expect(results).toContain("Assertions")
    expect(results).toContain("Captures")
    expect(results).toContain(
      "Available to later requests in this collection run.",
    )
    expect(results).toContain("edit assert")
    expect(results).toContain("edit capture")
    const resultsActionLine = results
      .split("\n")
      .find((line) => line.includes("edit assert"))!
    expect(resultsActionLine.indexOf("edit assert")).toBeGreaterThan(20)
    expect(
      results.split("\n").findIndex((line) => line.includes("edit assert")),
    ).toBeGreaterThan(20)
    await act(async () => host.press("a"))
    await act(async () => host.press("c"))
    expect(assertionEdits).toBe(1)
    expect(captureEdits).toBe(1)

    await act(async () => host.press("right"))
    await renderOnce()
    expect(captureCharFrame()).toContain("GET example.com")
    await act(async () => host.press("escape"))
    expect(closes).toBe(1)
    cleanup()
  })

  it("keeps footer position stable when switching body tabs", async () => {
    const { renderer, renderOnce, captureCharFrame, host, cleanup } =
      await renderOverlay(
        makeEntry({
          request: {
            ...makeEntry().request,
            body: "request body",
          },
          response: {
            status: 200,
            statusText: "OK",
            headers: {},
            body: Array.from(
              { length: 20 },
              (_, i) => `response line ${i}`,
            ).join("\n"),
            timeMs: 12,
            size: 100,
          },
        }),
        () => {},
      )
    await renderOnce()
    const requestFooterRow = captureCharFrame()
      .split("\n")
      .findIndex((line) => line.includes("b copy"))
    await act(async () => host.press("right"))
    await renderOnce()
    const responseFooterRow = captureCharFrame()
      .split("\n")
      .findIndex((line) => line.includes("b copy"))
    expect(requestFooterRow).toBeGreaterThanOrEqual(0)
    expect(responseFooterRow).toBeGreaterThanOrEqual(0)
    expect(responseFooterRow).toBe(requestFooterRow)
    const footer = renderer.root.findDescendantById("timeline-detail-footer")!
    const panel = footer.parent!.parent!
    expect(
      panel.screenY + panel.height - (footer.screenY + footer.height),
    ).toBe(1)
    cleanup()
  })

  it("switches to the request and back with the arrows", async () => {
    const { renderOnce, captureCharFrame, host, cleanup } = await renderOverlay(
      makeEntry({
        response: {
          status: 200,
          statusText: "OK",
          headers: {},
          body: "response body content",
          timeMs: 1,
          size: 8,
        },
      }),
      () => {},
    )
    await renderOnce()
    await act(async () => host.press("right"))
    await renderOnce()
    expect(captureCharFrame()).toContain("(no body)")
    await act(async () => host.press("left"))
    await renderOnce()
    expect(captureCharFrame()).toContain("response body content")
    cleanup()
  })

  it("switches tabs and copies the active body when clicked without act warnings", async () => {
    using error = spyOn(console, "error").mockImplementation(() => {})
    const copied: string[] = []
    const { renderOnce, captureCharFrame, mockMouse, cleanup } =
      await renderOverlay(
        makeEntry({
          request: {
            ...makeEntry().request,
            body: "request body",
          },
          response: {
            status: 200,
            statusText: "OK",
            headers: {},
            body: "response body",
            timeMs: 1,
            size: 13,
          },
        }),
        () => {},
        true,
        { onCopyBody: (body) => copied.push(body) },
      )
    await renderOnce()
    const rows = captureCharFrame().split("\n")
    const tabY = rows.findIndex((row) => row.includes("Request "))
    await act(async () => {
      await mockMouse.click(
        rows[tabY]!.indexOf("Request "),
        tabY,
        MouseButtons.LEFT,
      )
    })
    await act(async () => renderOnce())
    const updatedRows = captureCharFrame().split("\n")
    const footerY = updatedRows.findIndex((row) => row.includes("b copy"))
    expect(updatedRows[footerY]).not.toContain("·")
    await act(async () => {
      await mockMouse.click(
        updatedRows[footerY]!.indexOf("b copy"),
        footerY,
        MouseButtons.LEFT,
      )
    })
    expect(copied).toEqual(["request body"])
    cleanup()
    expect(error).not.toHaveBeenCalled()
  })

  it("wraps long request URL onto lines below method", async () => {
    const longUrl =
      "https://gci-leadhub.planok.dev/api/v1/leads/?status=incomplete&page=1&limit=50"
    const { renderOnce, captureCharFrame, cleanup } = await renderOverlay(
      makeEntry({
        request: {
          id: "leads/get-leads",
          name: "Get Leads",
          method: "GET",
          url: longUrl,
          headers: {},
          params: [],
        },
      }),
      () => {},
    )
    await renderOnce()
    const frame = captureCharFrame()
    const lines = frame.split("\n")
    const methodLineIndex = lines.findIndex((l) =>
      l.includes("GET https://gci-leadhub.planok.dev"),
    )
    const tabsLineIndex = lines.findIndex((l) => l.includes("Headers"))
    expect(methodLineIndex).toBeGreaterThanOrEqual(0)
    expect(lines[methodLineIndex + 1]).toContain("page=1&limit=50")
    expect(frame).toContain("leads/Get Leads")
    expect(tabsLineIndex).toBeGreaterThan(methodLineIndex)
    cleanup()
  })

  it("consumes modal keys before background handlers", async () => {
    let closed = false
    const { renderOnce, host, keymap, cleanup } = await renderOverlay(
      makeEntry(),
      () => {
        closed = true
      },
    )
    const backgroundKeys: string[] = []
    const disposeBackground = keymap.intercept(
      "key",
      (ctx) => backgroundKeys.push(ctx.event.name),
      { priority: 0 },
    )

    await renderOnce()
    await act(async () => {
      host.press("e")
      host.press("escape")
    })

    expect(closed).toBe(true)
    expect(backgroundKeys).toEqual([])
    disposeBackground()
    cleanup()
  })

  it("resets to the response when reopened", async () => {
    const entry = makeEntry({
      response: {
        status: 200,
        statusText: "OK",
        headers: {},
        body: "response",
        timeMs: 1,
        size: 8,
      },
    })
    const { keymap, host, cleanup } = setupKeymap()
    ;(
      keymap as unknown as { setData: (key: string, value: string) => void }
    ).setData("app.overlay", "none")
    let setVisible: ((visible: boolean) => void) | undefined
    const render = await testRender(
      <KeymapProvider keymap={keymap}>
        <ThemeProvider activeIndex={0} previewIndex={null}>
          <TimelineDetailHarness
            entry={entry}
            setVisibleRef={(set) => (setVisible = set)}
          />
        </ThemeProvider>
      </KeymapProvider>,
      { width: 80, height: 30 },
    )
    const { renderOnce, captureCharFrame } = render
    await renderOnce()
    await act(async () => host.press("right"))
    await renderOnce()
    expect(captureCharFrame()).toContain("(no body)")

    await act(async () => setVisible?.(false))
    await renderOnce()
    await act(async () => setVisible?.(true))
    await renderOnce()
    expect(captureCharFrame()).not.toContain("(no body)")
    cleanup()
  })

  it("masks bearer token when explicit Authorization header present", async () => {
    const entry = makeEntry({
      request: {
        id: "req-auth",
        name: "Auth test",
        method: "GET",
        url: "https://example.com",
        headers: {
          Authorization: {
            value: "Bearer secret-leak-123",
            enabled: true,
          },
          "Content-Type": {
            value: "application/json",
            enabled: true,
          },
        },
        params: [],
        auth: { type: "bearer", token: "secret-leak-123" },
      },
      response: {
        status: 200,
        statusText: "OK",
        headers: {},
        body: "{}",
        timeMs: 5,
        size: 2,
      },
    })
    const { renderOnce, captureCharFrame, host, cleanup } = await renderOverlay(
      entry,
      () => {},
    )
    for (let i = 0; i < 2; i++) await act(async () => host.press("right"))
    await renderOnce()
    const frame = captureCharFrame()
    expect(frame).toContain("Bearer ")
    expect(frame).not.toContain("secret-leak-123")
    expect(frame).toContain("Content-Type")
    expect(frame).toContain("application/json")
    cleanup()
  })

  it("masks api_key header when raw key matches auth config", async () => {
    const entry = makeEntry({
      request: {
        id: "req-apikey",
        name: "API Key test",
        method: "GET",
        url: "https://example.com",
        headers: {
          "X-API-Key": { value: "secret-api-key", enabled: true },
        },
        params: [],
        auth: {
          type: "api_key",
          key: "X-API-Key",
          value: "secret-api-key",
          placement: "header",
        },
      },
    })
    const { renderOnce, captureCharFrame, host, cleanup } = await renderOverlay(
      entry,
      () => {},
    )
    for (let i = 0; i < 2; i++) await act(async () => host.press("right"))
    await renderOnce()
    const frame = captureCharFrame()
    expect(frame).toContain("X-API-Key")
    expect(frame).not.toContain("secret-api-key")
    cleanup()
  })

  it("scrolls back to body top when home is pressed", async () => {
    const body = JSON.stringify(
      { data: Array.from({ length: 500 }, (_, i) => ({ id: i })) },
      null,
      2,
    )
    const { renderOnce, captureCharFrame, host, cleanup } = await renderOverlay(
      makeEntry({
        response: {
          status: 200,
          statusText: "OK",
          headers: {},
          body,
          timeMs: 12,
          size: body.length,
        },
      }),
      () => {},
    )
    await renderOnce()

    await act(async () => {
      host.press("end")
      await new Promise((resolve) => setTimeout(resolve, 20))
      await renderOnce()
    })
    expect(captureCharFrame()).toContain('"id": 499')

    await act(async () => {
      host.press("home")
      await new Promise((resolve) => setTimeout(resolve, 20))
      await renderOnce()
    })
    expect(captureCharFrame()).toContain('"data"')
    expect(captureCharFrame()).toContain('"id": 0')
    cleanup()
  })

  it("scrolls the response body with the mouse wheel", async () => {
    const body = JSON.stringify(
      { data: Array.from({ length: 100 }, (_, i) => ({ id: i })) },
      null,
      2,
    )
    const { renderer, renderOnce, mockMouse, cleanup } = await renderOverlay(
      makeEntry({
        response: {
          status: 200,
          statusText: "OK",
          headers: {},
          body,
          timeMs: 12,
          size: body.length,
        },
      }),
      () => {},
    )
    await renderOnce()
    const editor = renderer.root.findDescendantById(
      "timeline-body-editor",
    ) as CodeEditorRenderable
    await act(async () => {
      await mockMouse.scroll(editor.screenX + 1, editor.screenY + 1, "down")
      await renderOnce()
    })

    expect(editor.scrollY).toBeGreaterThan(0)
    cleanup()
  })

  it("formats header groups for copying", () => {
    expect(
      formatHeaderGroups([
        {
          title: "Received",
          headers: [
            { key: "Content-Type", value: "application/json" },
            { key: "Date", value: "today" },
          ],
        },
        { title: "Sent", headers: [{ key: "Accept", value: "*/*" }] },
      ]),
    ).toBe(
      "Received\nContent-Type: application/json\nDate: today\n\nSent\nAccept: */*",
    )
  })

  it("keeps the open tab when it shows a newer or older entry", async () => {
    const { keymap, host, cleanup } = setupKeymap()
    const entries = ["newest", "middle", "oldest"].map((name, i) =>
      makeEntry({
        timestamp: 3 - i,
        request: { ...makeEntry().request, name, body: `sent by ${name}` },
      }),
    )
    function Harness() {
      const [at, setAt] = useState(1)
      return (
        <TimelineDetailOverlay
          visible
          entry={entries[at]!}
          turn={{
            by: (step) => setAt(Math.min(2, Math.max(0, at + step))),
            newer: at > 0,
            older: at < 2,
          }}
          onClose={() => {}}
        />
      )
    }
    const h = await act(async () =>
      testRender(
        <KeymapProvider keymap={keymap}>
          <ThemeProvider activeIndex={0} previewIndex={null}>
            <Harness />
          </ThemeProvider>
        </KeymapProvider>,
        { width: 80, height: 30 },
      ),
    )
    const frame = async () => {
      await act(async () => h.renderOnce())
      return h.captureCharFrame()
    }
    const press = async (key: string) => {
      await act(async () => host.press(key))
      return frame()
    }
    expect(await press("right")).toContain("sent by middle")
    expect(await press("n")).toContain("sent by newest")
    // There is no newer one.
    expect(await press("n")).toContain("sent by newest")
    const rows = (await frame()).split("\n")
    const y = rows.findIndex((row) => row.includes("o older"))
    await act(async () =>
      h.mockMouse.click(rows[y]!.indexOf("older"), y, MouseButtons.LEFT),
    )
    expect(await frame()).toContain("sent by middle")
    expect(await press("o")).toContain("sent by oldest")
    cleanup()
    act(() => h.renderer.destroy())
  })

  it("asks again before it reads the large body of the next entry", async () => {
    const { keymap, host, cleanup } = setupKeymap()
    const size = 9 * 1024 * 1024
    const entries = ["first", "second"].map((file, i) =>
      makeEntry({
        timestamp: 2 - i,
        response: {
          ...okResponse,
          size,
          bodyRef: { file, encoding: "gzip", size },
        },
      }),
    )
    const loads: string[] = []
    function Harness() {
      const [at, setAt] = useState(0)
      return (
        <TimelineDetailOverlay
          visible
          entry={entries[at]!}
          turn={{ by: () => setAt(1), newer: false, older: true }}
          onLoadBody={async (ref) => {
            loads.push(ref.file)
            return "body"
          }}
          onClose={() => {}}
        />
      )
    }
    const h = await act(async () =>
      testRender(
        <KeymapProvider keymap={keymap}>
          <ThemeProvider activeIndex={0} previewIndex={null}>
            <Harness />
          </ThemeProvider>
        </KeymapProvider>,
        { width: 80, height: 30 },
      ),
    )
    await act(async () => host.press("v"))
    expect(loads).toEqual(["first"])
    await act(async () => host.press("o"))
    await act(async () => h.renderOnce())
    expect(h.captureCharFrame()).toContain("over the 5.0MB render limit")
    expect(loads).toEqual(["first"])
    await act(async () => host.press("v"))
    expect(loads).toEqual(["first", "second"])
    cleanup()
    act(() => h.renderer.destroy())
  })

  it("keeps rows for the body below long details on a short terminal", async () => {
    const h = await renderOverlay(
      makeEntry({
        envName: "environment-".repeat(20),
        request: {
          ...makeEntry().request,
          url: `https://example.com/?${"filter=value&".repeat(40)}`,
        },
        error: { message: "failed ".repeat(60) },
        response: { ...okResponse, body: '{"a":1,"b":2}' },
      }),
      () => {},
    )
    await act(async () => h.resize(80, 20))
    await act(async () => h.renderOnce())
    await act(async () => h.renderOnce())
    const frame = h.captureCharFrame()
    expect(frame).toContain("environment-")
    expect(frame).toContain('"a": 1')
    expect(frame).toMatch(/Response +Request/)
    expect(frame).toContain("e export")
    h.cleanup()
  })

  it("has no newer and older for a Runner result", async () => {
    const h = await renderOverlay(makeEntry(), () => {})
    await act(async () => h.renderOnce())
    expect(h.captureCharFrame()).not.toMatch(/newer|older/)
    h.cleanup()
  })

  it("triggers onCopyHeaders and onCopyBody for the active tab and renders footer hints", async () => {
    let copiedHeaders = ""
    let copiedBody = ""
    const entry = makeEntry({
      request: {
        id: "req-1",
        name: "Test",
        method: "POST",
        url: "https://example.com",
        headers: { "X-Test": { value: "req-val", enabled: true } },
        params: [],
        body: '{"req":true}',
      },
      response: {
        status: 200,
        statusText: "OK",
        headers: { "content-type": "application/json" },
        body: '{"res":true}',
        timeMs: 10,
        size: 12,
      },
    })

    const { renderOnce, host, cleanup, captureCharFrame } = await renderOverlay(
      entry,
      () => {},
      true,
      {
        onCopyHeaders: (h) => {
          copiedHeaders = h
        },
        onCopyBody: (b) => {
          copiedBody = b
        },
      },
    )
    await renderOnce()

    const frame = captureCharFrame()
    expect(frame).toContain("b copy")
    expect(frame).toContain("e export")

    await act(async () => host.press("b"))
    expect(copiedBody).toBe('{"res":true}')

    await act(async () => host.press("right"))
    await renderOnce()
    await act(async () => host.press("b"))
    expect(copiedBody).toBe('{"req":true}')

    await act(async () => host.press("right"))
    await renderOnce()

    expect(captureCharFrame()).toContain("h copy")
    await act(async () => host.press("h"))
    expect(copiedHeaders).toBe(
      "Received\ncontent-type: application/json\n\nSent\nX-Test: req-val",
    )

    cleanup()
  })
})

function TimelineDetailHarness({
  entry,
  setVisibleRef,
}: {
  entry: TimelineEntry
  setVisibleRef: (setVisible: (visible: boolean) => void) => void
}) {
  const [visible, setVisible] = useState(true)
  setVisibleRef(setVisible)
  return (
    <TimelineDetailOverlay visible={visible} entry={entry} onClose={() => {}} />
  )
}
