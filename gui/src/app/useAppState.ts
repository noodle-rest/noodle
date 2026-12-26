import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { onQuitRequest, type Settings, type TabPrefs } from "../backend/noodle"
import { searchEditor } from "../editor/CodeEditor"
import { colorOf } from "../environments/colors"
import { saveOrAsk } from "../environments/EnvironmentDialogs"
import type { FocusKind } from "../keyboard/footer"
import { appKeys, keyLabel, type ActionName } from "../keyboard/keys"
import { enterPane, type Pane } from "../keyboard/navigation"
import { getVisibleRequestTabs } from "../../../src/ui/requestTabContent"
import {
  REQUEST_TAB_KINDS,
  REQUEST_TABS,
  type RequestTab,
} from "../requests/RequestPane"
import { RESPONSE_TABS } from "../response/ResponsePane"
import { applyTheme } from "../theme"
import { isDirty, useWorkspace } from "./useWorkspace"

export type DialogKind =
  | "new-request"
  | "new-folder"
  | "new-environment"
  | "edit"
  | "duplicate"
  | "delete"
  | "discard"
  | "conflict"
  | "leave"
  | "switch"
  | "quit"
  | "shortcuts"
  | "discard-all"
  | "code"

export type Picker =
  | "commands"
  | "requests"
  | "collections"
  | "environments"
  | "themes"

/** A share of the window, within reason. */
export const defaultSidebar = () =>
  Math.min(320, Math.max(220, innerWidth * 0.23))

/** The workspace, what is open on the screen, and the steps that change it. */
export function useAppState(initial: Settings) {
  const [dialog, setDialog] = useState<DialogKind | null>(null)
  const workspace = useWorkspace(initial, () => setDialog("conflict"))
  const {
    settings,
    configure,
    dir,
    setDir,
    collection,
    environments,
    inEditor,
    key,
    current,
    openTabs,
    openTab,
    selectedId,
    save,
    hasUnsaved,
    notice,
  } = workspace
  const { theme, layout, keybinds, keybindError } = settings
  const keys = appKeys(keybinds)
  /** The shortcut of an action as text, unless it has none. */
  const keyFor = (name: ActionName) => keys[name][0] && keyLabel(keys[name][0])
  const withKey = (label: string, name: ActionName) =>
    [label, keyFor(name)].filter(Boolean).join("  ")
  const [dismissed, setDismissed] = useState<string>()
  // Stays while requests open and close, until it is read or the file is fixed.
  const shownNotice =
    notice ??
    (keybindError && keybindError !== dismissed
      ? { text: keybindError, error: true }
      : undefined)
  const [picker, setPicker] = useState<Picker | null>(null)
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null)
  const [sidebar, setSidebar] = useState(defaultSidebar)
  const [sidebarHidden, setSidebarHidden] = useState(false)
  const [pane, setPane] = useState<Pane>("sidebar")
  /** The pane that hides the other one, until another request opens. */
  const [full, setFull] = useState<Pane | null>(null)
  const [focused, setFocused] = useState<FocusKind>("none")
  /** Shows a letter on each target, until one is pressed. */
  const [jumping, setJumping] = useState(false)
  /** The tabs that were open in this session, which stay in view when empty. */
  const [revealed, setRevealed] = useState<
    Record<string, TabPrefs["requestTab"][]>
  >({})
  const visible = getVisibleRequestTabs(
    current?.draft ?? null,
    "headers",
    revealed[key],
  )
  const requestTabs = REQUEST_TABS.filter((tab) =>
    visible.includes(REQUEST_TAB_KINDS[tab]),
  )
  const requestTab =
    requestTabs.find((tab) => REQUEST_TAB_KINDS[tab] === openTabs.requestTab) ??
    "Headers"
  const reveal = (tab: RequestTab) =>
    setRevealed((all) => {
      const kind = REQUEST_TAB_KINDS[tab]
      const open = all[key] ?? []
      return open.includes(kind) ? all : { ...all, [key]: [...open, kind] }
    })
  // Removing the last row must not close the tab.
  const isOpen = !!current
  useEffect(() => {
    if (isOpen) reveal(requestTab)
  }, [key, requestTab, isOpen])
  /** A renamed request keeps its opened tabs. */
  const editRequest = async (
    ...form: Parameters<typeof workspace.editRequest>
  ) => {
    const renamed = await workspace.editRequest(...form)
    setRevealed((all) => ({ ...all, [renamed]: all[key] ?? [] }))
  }
  const openRequestTab = (tab: RequestTab) => {
    reveal(tab)
    openTab(selectedId!, { requestTab: REQUEST_TAB_KINDS[tab] })
  }
  const responseTab =
    RESPONSE_TABS.find((tab) => tab.toLowerCase() === openTabs.responseTab) ??
    "Body"
  /** The response whose body was copied last. */
  const [copied, setCopied] = useState<object>()

  /** The request as it was when its Edit dialog opened, for the version. */
  const editing = useRef(current)
  if (dialog !== "edit") editing.current = current

  // A transition starts a frame later, when a second key may have come.
  const shownLayout = useRef(layout)
  shownLayout.current = layout
  const switchLayout = () => {
    const change = () =>
      configure({
        layout: shownLayout.current === "stacked" ? "side-by-side" : "stacked",
      })
    // Older versions of macOS do not have it.
    if (
      !document.startViewTransition ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return change()
    // Another one can cut it short.
    document.startViewTransition(() => flushSync(change)).ready.catch(() => {})
  }
  // The theme picker previews themes; closing it brings the saved one back.
  useEffect(() => {
    if (picker !== "themes") applyTheme(theme)
  }, [theme, picker])

  useEffect(() => onQuitRequest(() => setDialog("quit")), [])

  const activePane = current || environments.current ? pane : "sidebar"
  const response = current?.result?.response
  // The response text, while its pane is the active one and shows it.
  const bodyText =
    activePane === "response" &&
    responseTab === "Body" &&
    response?.bodyKind !== "binary"
      ? response?.body
      : undefined
  const searchPane = () =>
    searchEditor(document.querySelector(`[data-pane="${activePane}"]`)!)

  const copyBody = async () => {
    if (!response?.body) return
    await navigator.clipboard.writeText(response.body)
    setCopied(response)
  }
  const toggleSidebar = () => {
    setSidebarHidden(!sidebarHidden)
    if (pane === "sidebar") setPane("url")
  }
  useEffect(() => setFull(null), [key])
  const canExpand = activePane === "request" || activePane === "response"
  const toggleFull = () => {
    if (full) setFull(null)
    else if (canExpand) setFull(activePane)
  }

  const openEditor = () => {
    if (!collection) return
    if (!inEditor) flushSync(environments.open)
    if (!enterPane("sidebar")) enterPane("request")
  }
  /** Where the user goes after the dialog about the unsaved changes. */
  const leaving = useRef(() => {})
  /** Everything that leaves the open environment goes through this. */
  const leave = (next: () => void) => {
    if (!environments.dirty) return next()
    leaving.current = next
    setDialog("leave")
  }
  /** The collection to open once the unsaved changes are discarded. */
  const [nextCollection, setNextCollection] = useState({ path: "", name: "" })
  const switchCollection = (next: { path: string; name: string }) => {
    if (next.path === dir) return
    if (!hasUnsaved) return setDir(next.path)
    setNextCollection(next)
    setDialog("switch")
  }
  const closeEditor = () =>
    leave(() => {
      flushSync(environments.close)
      if (!enterPane("sidebar")) enterPane("url")
    })
  /** Opens a dialog; these two end in another environment. */
  const ask = (dialog: DialogKind) =>
    dialog === "new-environment" || dialog === "duplicate"
      ? leave(() => setDialog(dialog))
      : setDialog(dialog)
  const saveOpen = () =>
    inEditor ? saveOrAsk(environments, setDialog) : save()
  /** Not another one that opened since, to quit for example. */
  const close = () => setDialog((open) => (open === dialog ? null : open))

  const environmentColor = (name?: string) =>
    colorOf(collection?.environments.find((item) => item.name === name)?.color)
  const dirty = inEditor ? environments.dirty : !!current && isDirty(current)
  const busy = !!current?.sending

  return {
    ...workspace,
    editRequest,
    dialog,
    setDialog,
    close,
    picker,
    setPicker,
    menuAt,
    setMenuAt,
    sidebar,
    setSidebar,
    sidebarHidden,
    setSidebarHidden,
    toggleSidebar,
    setPane,
    activePane,
    full,
    canExpand,
    toggleFull,
    focused,
    setFocused,
    jumping,
    setJumping,
    requestTabs,
    requestTab,
    openRequestTab,
    responseTab,
    copied,
    setDismissed,
    shownNotice,
    editing,
    keys,
    keyFor,
    withKey,
    switchLayout,
    response,
    bodyText,
    searchPane,
    copyBody,
    openEditor,
    closeEditor,
    leaving,
    leave,
    nextCollection,
    switchCollection,
    ask,
    saveOpen,
    environmentColor,
    dirty,
    busy,
  }
}

export type AppState = ReturnType<typeof useAppState>
