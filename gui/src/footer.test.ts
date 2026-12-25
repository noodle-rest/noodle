import { expect, it } from "bun:test"
import { footerHints, type FocusKind } from "./footer"
import { REQUEST_TABS } from "./RequestPane"
import type { Pane } from "./navigation"

// Not a plain import: its terminal elements do not pass the types of this app.
const { getKeybindingHints } = await import(
  String("../../src/ui/keybindingHints")
)
const { bindingDefaults } = await import(String("../../src/ui/keybind"))

/** Only the terminal app has the visual view, and Tab out of the filter. */
const MISSING = ["visual", "results"]

const focuses: Record<string, string> = { url: "urlbar" }
const tabIds: Record<string, string> = { Path: "pathParams" }
const modes: Record<FocusKind, string> = {
  none: "base",
  row: "browse",
  text: "edit",
  description: "edit",
  search: "edit",
}

/** The footer of the terminal app, in the order of StatusBar.tsx. */
function terminal(
  pane: Pane,
  focus: FocusKind,
  tab: string,
  bodyType: string | undefined,
  text: boolean,
) {
  const { footer } = getKeybindingHints({
    view: "main",
    focus: focuses[pane] ?? pane,
    paneMode: modes[focus],
    collectionMode: "collection",
    overlayActive: false,
    jumpMode: false,
    tab: pane === "response" ? "body" : (tabIds[tab] ?? tab.toLowerCase()),
    bodyType,
    sendState: text
      ? { status: "done", response: { bodyKind: "text", body: "{}" } }
      : { status: "idle" },
    queryVisible: focus === "search",
    responseBodyView: "source",
    editingDescription: focus === "description",
    keybinds: bindingDefaults(),
  }) as { footer: { word: string; command?: string }[] }
  const expands = footer.filter(({ word }) => word === "expand")
  const rest = footer.filter(({ word }) => word !== "expand")
  return [
    ...expands,
    ...rest.slice(0, 5),
    ...(expands.length ? [{ word: "commands" }] : []),
  ]
    .map(({ word }) => word)
    .filter((word) => !MISSING.includes(word))
}

const cases: [Pane, FocusKind, string, string | undefined, boolean][] = [
  ["sidebar", "none", "Headers", undefined, false],
  ["url", "text", "Headers", undefined, false],
  ["request", "description", "Settings", undefined, false],
  ["response", "none", "Headers", undefined, false],
  ["response", "text", "Headers", undefined, true],
  ["response", "search", "Headers", undefined, true],
  ...REQUEST_TABS.flatMap((tab) =>
    (["none", "row", "text"] as const).flatMap((focus) =>
      [undefined, "json", "xml", "multipart", "urlencoded", "binary"].map(
        (type): (typeof cases)[number] => ["request", focus, tab, type, false],
      ),
    ),
  ),
]

it("shows the footer of the terminal app", () => {
  for (const [pane, focus, requestTab, bodyType, responseText] of cases) {
    const { left, right } = footerHints({
      pane,
      focus,
      requestTab,
      bodyType,
      responseText,
      collection: true,
      overlay: false,
      jumping: false,
    })
    const name = [pane, focus, requestTab, bodyType].join(" ")
    expect([name, ...left.map(({ word }) => word)]).toEqual([
      name,
      ...terminal(pane, focus, requestTab, bodyType, responseText),
    ])
    expect(right).toEqual([{ action: "request_send", word: "send" }])
  }
})
