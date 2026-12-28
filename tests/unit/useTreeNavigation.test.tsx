import { describe, it, expect, beforeEach, afterEach } from "bun:test"
import {
  act,
  useEffect,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react"
import { createTestRender } from "../testRender"
import { KeymapProvider } from "@opentui/keymap/react"
import { setupKeymap } from "./_helpers"
import { useTreeNavigation } from "../../src/hooks/useTreeNavigation"
import { getEditRequestYamlFile } from "../../src/ui/commandActions"
import type { CollectionItem } from "../../src/schema"

const testRender = createTestRender()

function req(id: string): CollectionItem {
  return {
    type: "request" as const,
    data: {
      id,
      name: id,
      method: "GET",
      url: "https://example.com",
      headers: {},
      params: [],
      timeout: 0,
      followRedirects: true,
      maxRedirects: 5,
      auth: { type: "none" as const },
    },
  }
}

function fld(path: string, children: CollectionItem[]): CollectionItem {
  const id = path.split("/").pop()!
  return {
    type: "folder" as const,
    data: { id, name: id, path, children },
  }
}

interface Props {
  initialSelectedId?: string
  initialExpanded?: string[]
  /** The saved open folders come after the requests. */
  expandedLate?: boolean
  initialItems: CollectionItem[]
  onStateChange?: (state: string) => void
  onSelectionRefChange?: (selectedId: string, refId: string) => void
  afterMount?: (
    setSelectedId: (id: string) => void,
    setItems: (items: CollectionItem[]) => void,
    expandFolder: (path: string) => void,
    revealRequest: (id: string) => void,
    revealFolder: (path: string) => void,
    selectedIdRef: { current: string | null },
  ) => void
}

function Harness({
  initialSelectedId,
  initialExpanded,
  expandedLate,
  initialItems,
  onStateChange,
  onSelectionRefChange,
  afterMount,
}: Props): ReactNode {
  const [items, setItems] = useState(initialItems)
  const [saved, setSaved] = useState(() =>
    initialExpanded && !expandedLate ? new Set(initialExpanded) : undefined,
  )
  useEffect(() => {
    if (expandedLate) setSaved(new Set(initialExpanded))
  }, [])
  const {
    selectedId,
    selectedIdRef,
    setSelectedId,
    expandFolder,
    revealRequest,
    revealFolder,
    cursorIndex,
    focusedFolderPath,
  } = useTreeNavigation(items, () => true, initialSelectedId, saved)

  useEffect(() => {
    afterMount?.(
      setSelectedId,
      setItems,
      expandFolder,
      revealRequest,
      revealFolder,
      selectedIdRef,
    )
  }, [])

  useEffect(() => {
    onStateChange?.(
      `${selectedId ?? ""}|${cursorIndex}|${focusedFolderPath ?? "request"}`,
    )
  }, [cursorIndex, focusedFolderPath, onStateChange, selectedId])

  useLayoutEffect(() => {
    onSelectionRefChange?.(selectedId ?? "", selectedIdRef.current ?? "")
  }, [onSelectionRefChange, selectedId, selectedIdRef])

  return <text>{`s:${selectedId ?? ""}|c:${cursorIndex}`}</text>
}

describe("useTreeNavigation", () => {
  let keyCleanup: (() => void) | undefined

  beforeEach(() => {
    keyCleanup = undefined
  })

  afterEach(() => {
    keyCleanup?.()
  })

  function render(element: ReactNode) {
    const { keymap, cleanup } = setupKeymap()
    keyCleanup = cleanup
    return testRender(
      <KeymapProvider keymap={keymap}>{element}</KeymapProvider>,
      { width: 80, height: 10 },
    )
  }

  it("selects new request when initialSelectedId is a folder path", async () => {
    const items1 = [fld("users", [])]
    const items2 = [fld("users", [req("users/list")])]

    const { renderOnce, captureCharFrame } = await render(
      <Harness
        initialSelectedId="users/"
        initialItems={items1}
        afterMount={(setSelectedId, setItems, expandFolder) => {
          setTimeout(() => {
            expandFolder("users")
            setSelectedId("users/list")
            setItems(items2)
          }, 5)
        }}
      />,
    )

    await renderOnce()
    await renderOnce()

    // Wait for the create flow to complete
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30))
    })
    await renderOnce()
    const frame = captureCharFrame()

    // selectedId should be "users/list" (not null) and cursor should
    // point to the request (not the folder)
    expect(frame).toContain("s:users/list")
    expect(frame).toContain("c:1")
  })

  it("keeps folder cursor when initialSelectedId is a folder and no request selected", async () => {
    const items = [fld("users", [])]

    const { renderOnce, captureCharFrame } = await render(
      <Harness initialSelectedId="users/" initialItems={items} />,
    )

    await renderOnce()
    await renderOnce()
    const frame = captureCharFrame()

    // No request selected, cursor should be at folder index (0)
    expect(frame).toContain("s:")
    expect(frame).toContain("c:0")
  })

  it("selects request from initialSelectedId when it names a request", async () => {
    const items = [fld("users", [req("users/list")])]

    const { renderOnce, captureCharFrame } = await render(
      <Harness initialSelectedId="users/list" initialItems={items} />,
    )

    await renderOnce()
    await renderOnce()
    const frame = captureCharFrame()

    expect(frame).toContain("s:users/list")
    expect(frame).toContain("c:1")
  })

  it.each([
    ["with its parent closed", "a/b/", [], false],
    ["below an open folder", "z/", ["a"], false],
    ["below a folder that opens later", "z/", ["a"], true],
    ["in a folder that opens later", "a/b/", ["a"], true],
  ] as const)(
    "reopens on the last folder %s",
    async (_, initialSelectedId, initialExpanded, expandedLate) => {
      const states: string[] = []
      const { renderOnce } = await render(
        <Harness
          initialSelectedId={initialSelectedId}
          initialExpanded={[...initialExpanded]}
          expandedLate={expandedLate}
          initialItems={[
            fld("a", [fld("a/b", [req("a/b/one")]), req("a/two")]),
            fld("z", [req("z/three")]),
          ]}
          onStateChange={(state) => states.push(state)}
        />,
      )
      await renderOnce()
      await renderOnce()
      expect(states.at(-1)?.split("|")[2]).toBe(initialSelectedId.slice(0, -1))
    },
  )

  it("keeps the last request when the open folders load later", async () => {
    const states: string[] = []
    const { renderOnce } = await render(
      <Harness
        initialSelectedId="z/three"
        initialExpanded={["a"]}
        expandedLate
        initialItems={[fld("a", [req("a/two")]), fld("z", [req("z/three")])]}
        onStateChange={(state) => states.push(state)}
      />,
    )
    await renderOnce()
    await renderOnce()
    expect(states.at(-1)).toBe("z/three|3|request")
  })

  it("opens the first request when the last folder is gone", async () => {
    const states: string[] = []
    const { renderOnce } = await render(
      <Harness
        initialSelectedId="gone/"
        initialItems={[req("first")]}
        onStateChange={(state) => states.push(state)}
      />,
    )
    await renderOnce()
    await renderOnce()
    expect(states.at(-1)).toBe("first|0|request")
  })

  it.each([
    ["m/", "z"],
    ["z/", "m"],
  ])(
    "stays on a folder after the last folder %s is deleted",
    async (initialSelectedId, next) => {
      const states: string[] = []
      const items = ["a", "m", "z"].map((id) => fld(id, [req(`${id}/one`)]))
      let setItems!: (items: CollectionItem[]) => void
      const { renderOnce } = await render(
        <Harness
          initialSelectedId={initialSelectedId}
          initialItems={items}
          onStateChange={(state) => states.push(state)}
          afterMount={(_, set) => (setItems = set)}
        />,
      )
      await renderOnce()
      await act(async () =>
        setItems(
          items.filter(
            ({ data }) => data.name !== initialSelectedId.slice(0, -1),
          ),
        ),
      )
      await renderOnce()
      expect(states.at(-1)).toBe(`|1|${next}`)
    },
  )

  it("updates the YAML command target before navigation re-renders", async () => {
    const items = [req("first"), req("second")]
    let yamlTarget = ""

    const { renderOnce } = await render(
      <Harness
        initialItems={items}
        afterMount={(
          setSelectedId,
          _setItems,
          _expandFolder,
          _revealRequest,
          _revealFolder,
          selectedIdRef,
        ) => {
          setSelectedId("second")
          yamlTarget =
            getEditRequestYamlFile({
              collectionDir: "/tmp/collection",
              collectionRef: {
                current: { id: "collection", name: "collection", items },
              },
              selectedIdRef,
              focusedFolderPathRef: { current: null },
              focusRef: { current: "sidebar" },
            } as never)?.requestId ?? ""
        }}
      />,
    )

    await renderOnce()

    expect(yamlTarget).toBe("second")
  })

  it("reveals a request inside collapsed ancestor folders", async () => {
    const items = [
      req("root/list"),
      fld("users", [fld("users/admin", [req("users/admin/list")])]),
    ]
    const { renderOnce, captureCharFrame } = await render(
      <Harness
        initialItems={items}
        afterMount={(
          _setSelectedId,
          _setItems,
          _expandFolder,
          revealRequest,
        ) => {
          setTimeout(() => revealRequest("users/admin/list"), 5)
        }}
      />,
    )

    await renderOnce()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    await renderOnce()
    const frame = captureCharFrame()

    expect(frame).toContain("s:users/admin/list")
    // Finder selection must reveal both collapsed ancestors and move the
    // sidebar cursor to the selected request.
    expect(frame).toContain("c:3")
  })

  it("reveals a folder inside collapsed ancestor folders and positions cursor on folder node", async () => {
    const items = [
      req("root/list"),
      fld("users", [fld("users/admin", [req("users/admin/list")])]),
    ]
    const { renderOnce, captureCharFrame } = await render(
      <Harness
        initialItems={items}
        afterMount={(
          _setSelectedId,
          _setItems,
          _expandFolder,
          _revealRequest,
          revealFolder,
        ) => {
          setTimeout(() => revealFolder("users/admin"), 5)
        }}
      />,
    )

    await renderOnce()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
    })
    await renderOnce()
    const frame = captureCharFrame()

    // Cursor position should land on users/admin folder (index 2: root/list=0, users=1, users/admin=2)
    expect(frame).toContain("c:2")
  })

  it("does not expose a folder cursor while replacing a deleted request", async () => {
    const initialItems = [
      req("first"),
      req("deleted"),
      fld("users", [req("users/remaining")]),
    ]
    const nextItems = [req("first"), fld("users", [req("users/remaining")])]
    const states: string[] = []
    let replaceItems: ((items: CollectionItem[]) => void) | undefined
    let reveal: ((id: string) => void) | undefined

    const view = await render(
      <Harness
        initialItems={initialItems}
        onStateChange={(state) => states.push(state)}
        afterMount={(
          _setSelectedId,
          setItems,
          _expandFolder,
          revealRequest,
        ) => {
          replaceItems = setItems
          reveal = revealRequest
        }}
      />,
    )

    await view.renderOnce()
    await act(async () => reveal?.("deleted"))
    await view.renderOnce()
    expect(view.captureCharFrame()).toContain("s:deleted|c:1")

    states.length = 0
    await act(async () => replaceItems?.(nextItems))
    await view.renderOnce()

    expect(states).toEqual(["first|0|request"])
  })

  it("reveals a hidden fallback with its selection ref synchronized", async () => {
    const initialItems = [
      req("deleted"),
      fld("users", [req("users/remaining")]),
    ]
    const nextItems = [fld("users", [req("users/remaining")])]
    const states: string[] = []
    const refStates: string[] = []
    let replaceItems: ((items: CollectionItem[]) => void) | undefined

    const view = await render(
      <Harness
        initialItems={initialItems}
        onStateChange={(state) => states.push(state)}
        onSelectionRefChange={(selectedId, refId) =>
          refStates.push(`${selectedId}|${refId}`)
        }
        afterMount={(_setSelectedId, setItems) => {
          replaceItems = setItems
        }}
      />,
    )

    await view.renderOnce()
    states.length = 0
    refStates.length = 0
    await act(async () => replaceItems?.(nextItems))
    await view.renderOnce()

    expect(states).toEqual(["users/remaining|1|request"])
    expect(refStates).toEqual(["users/remaining|users/remaining"])
  })
})
