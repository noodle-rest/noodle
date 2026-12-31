import { useEffect, useMemo, useRef, useState } from "react"
import { flushSync } from "react-dom"
import {
  call,
  onQuitRequest,
  pickFile,
  quit,
  saveActivity,
  saveEntry,
  saveResponse,
  saveValue,
  type FoundFolder,
  type Settings,
  type TabPrefs,
} from "../backend/noodle"
import { FONT_SIZE } from "../../../src/fontSize"
import { relativeTime } from "../../../src/format"
import { activityParams } from "../folders/Activity"
import type { Origin, Place } from "../response/Results"
import { useCopied } from "../components/useCopied"
import { searchEditor } from "../editor/CodeEditor"
import type { ChangesView, DocumentationView } from "../editor/paneMenu"
import type { DefineVariable } from "../editor/variableValues"
import type { YamlView } from "../editor/YamlEditor"
import { folderYaml } from "../folders/useFolders"
import { colorOf } from "../environments/colors"
import { saveOrAsk } from "../environments/EnvironmentDialogs"
import type { FocusKind } from "../keyboard/footer"
import type { FolderFieldKind } from "../../../src/ui/editMode"
import { appKeys, keyLabel, type ActionName } from "../keyboard/keys"
import { enterPane, type Pane } from "../keyboard/navigation"
import type {
  Auth,
  Request,
  ResponseAssertion,
  ScriptFields,
  TimelineEntry,
} from "../../../src/schema"
import { isExternalScriptSource } from "../../../src/lang/scriptSource"
import {
  SCRIPT_TABS,
  scriptPhase,
  scriptText,
  type ScriptField,
} from "../../../src/scriptAuthoring"
import { getVisibleRequestTabs } from "../../../src/ui/requestTabContent"
import { syncPathParamsWithUrl } from "../../../src/ui/urlParams"
import {
  allRequests,
  folderNameAt,
  inheritedAuth,
  scriptsBefore,
  type Target,
} from "../requests/tree"
import { useMarks } from "../requests/useMarks"
import { useToken } from "../requests/useToken"
import {
  REQUEST_TAB_KINDS,
  REQUEST_TABS,
  type RequestTab,
} from "../requests/RequestPane"
import { bodyView, isRich } from "../response/bodyView"
import { freeName, jsonPathOf, type CheckedValue } from "../response/checkValue"
import { formatBody } from "../response/formatBody"
import type { ResponseActions } from "../response/BodyActions"
import { RESPONSE_TABS, type ResponseTab } from "../response/ResponsePane"
import { tabText } from "../response/tabText"
import { useJsonPath } from "../response/useJsonPath"
import {
  valueFile,
  type AtValue,
  type ValueActions,
} from "../response/valueActions"
import type { CollectionTab } from "../settings/pages"
import { applyTheme, systemLight } from "../theme"
import { cliNotice } from "./cliNotice"
import { useNews } from "./useNews"
import { useUpdate } from "./useUpdate"
import {
  isDirty,
  message,
  requestYaml,
  useWorkspace,
  type Notice,
} from "./useWorkspace"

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
  | "update"
  | "shortcuts"
  | "discard-all"
  | "code"
  | "leave-yaml"
  | "import"
  | "export"
  | "new-collection"
  | "make-collection"

export type Picker =
  | "commands"
  | "requests"
  | "collections"
  | "environments"
  | "themes"
  | "modes"
  | "failures"

/**
 * Copies a text that noodle still has to send. The engine only lets a key press or
 * click copy, so it gets the promise at once, not the text later.
 */
async function copyLater(text: Promise<string>) {
  const type = "text/plain"
  const blob = text.then((value) => new Blob([value], { type }))
  await Promise.all([
    text,
    navigator.clipboard.write([new ClipboardItem({ [type]: blob })]),
  ])
}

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
    environment,
    environments,
    inEditor,
    preferences,
    inSettings,
    inCollection,
    selectCollection,
    inRunner,
    runner,
    losesChanges,
    key,
    current,
    folder,
    folders,
    opened,
    keyOf,
    repair,
    openTabs,
    openTab,
    selectedId,
    save,
    hasUnsaved,
    unsaved,
    notice,
    setNotice,
  } = workspace
  const { theme, theme_mode, layout, keybinds, keybindError } = settings
  const collectionName =
    settings.collections.find(({ path }) => path === dir)?.name ?? dir
  const keys = appKeys(keybinds)
  /** The shortcut of an action as text. The palette always shows it. */
  const labelOf = (name: ActionName) => keys[name][0] && keyLabel(keys[name][0])
  /** The shortcut of an action as text, unless it has none or the settings hide them. */
  const keyFor = (name: ActionName) =>
    settings.gui_shortcuts ? labelOf(name) : undefined
  /** For a title. Its tooltip shows the key only while the settings hide the others. */
  const withKey = (label: string, name: ActionName) =>
    [label, labelOf(name)].filter(Boolean).join("  ")
  const [dismissed, setDismissed] = useState<string>()
  // Stays while requests open and close, until it is read or the file is fixed.
  const shownNotice =
    notice ??
    (keybindError && keybindError !== dismissed
      ? { text: keybindError, error: true }
      : undefined)
  const [lastNotice, setLastNotice] = useState<Notice & { at: number }>()
  useEffect(() => {
    if (notice && !notice.stays) setLastNotice({ ...notice, at: Date.now() })
  }, [notice])
  useEffect(() => {
    if (keybindError)
      setLastNotice({ text: keybindError, error: true, at: Date.now() })
  }, [keybindError])
  /** Shows it again, for who missed it. Without one, there is no command for it. */
  const showLastNotice =
    lastNotice &&
    (() => {
      const { at, text, error } = lastNotice
      const ago = relativeTime(at)
      setNotice({
        text: `${ago === "now" ? "Just now" : `${ago} ago`}: ${text}`,
        error,
        stays: true,
      })
    })
  const [picker, setPicker] = useState<Picker | null>(null)
  /** `inRoot` is the menu of the whole list, not of what is open. */
  const [menuAt, setMenuAt] = useState<{
    x: number
    y: number
    inRoot?: boolean
  } | null>(null)
  /** Whether the dialog creates in the root, and not beside what is open. */
  const [inRoot, setInRoot] = useState(false)
  const [sidebar, setSidebar] = useState(defaultSidebar)
  const [isHidden, setSidebarHidden] = useState(false)
  // Without a collection, there is nothing to list.
  const sidebarHidden = isHidden || !dir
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
  const usedTabs = REQUEST_TABS.filter((tab) =>
    visible.includes(REQUEST_TAB_KINDS[tab]),
  )
  const requestTab =
    usedTabs.find((tab) => REQUEST_TAB_KINDS[tab] === openTabs.requestTab) ??
    "Headers"
  const inPath =
    requestTab === "Path" ||
    syncPathParamsWithUrl([], current?.draft.url ?? "").length > 0
  // The documentation opens from the menu, like the YAML.
  const requestTabs = usedTabs.filter(
    (tab) => tab !== "Documentation" && (tab !== "Path" || inPath),
  )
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
  /** Moves a request or folder, whose opened tabs stay, and keeps the focus on its row. */
  const moveItem = async (from: string, target: Target) => {
    const follow = await workspace.move(from, target)
    if (!follow) return
    const inDir = `${dir}\n`
    flushSync(() =>
      setRevealed((all) =>
        Object.fromEntries(
          Object.entries(all).map(([key, tabs]) => [
            key.startsWith(inDir)
              ? inDir + follow(key.slice(inDir.length))
              : key,
            tabs,
          ]),
        ),
      ),
    )
    setRecentKeys((all) =>
      all.map((key) =>
        key.startsWith(inDir) ? inDir + follow(key.slice(inDir.length)) : key,
      ),
    )
    const row = document.querySelector<HTMLElement>(
      `[data-place="${CSS.escape(follow(from))}"]`,
    )
    row?.scrollIntoView({ block: "nearest" })
    // Its row can be a new one, which lost the focus.
    const focused = document.activeElement
    if (focused === document.body || focused?.closest('[data-pane="sidebar"]'))
      row?.focus()
  }
  /** The requests that were open, in every collection, the last one first. */
  const [recentKeys, setRecentKeys] = useState<string[]>([])
  const isSending = !!current?.sending
  useEffect(() => {
    if (!selectedId) return
    // Not each one that the arrows go past, unless it is sent.
    const timer = setTimeout(
      () => setRecentKeys((all) => [key, ...all.filter((it) => it !== key)]),
      isSending ? 0 : 1000,
    )
    return () => clearTimeout(timer)
  }, [key, selectedId, isSending])
  const recent = recentKeys
    .filter((key) => key.startsWith(`${dir}\n`))
    .map((key) => key.slice(dir.length + 1))
  /** The request whose changes since the last commit are in the place of its tabs. */
  const [changesOf, setChangesOf] = useState<string>()
  const openRequestTab = (tab: RequestTab) => {
    setChangesOf(undefined)
    reveal(tab)
    openTab(selectedId!, { requestTab: REQUEST_TAB_KINDS[tab] })
  }
  const responseTab =
    RESPONSE_TABS.find((tab) => tab.toLowerCase() === openTabs.responseTab) ??
    "Body"
  /** What was copied last, and from where. */
  const [lastCopy, setLastCopy] = useCopied<{
    of?: object
    tab: ResponseTab
    what: ActionName
  }>()
  /** The saved responses, and where. A weak reference does not keep old bodies. */
  const [saves, setSaves] = useState<
    { response: WeakRef<object>; path: string }[]
  >([])
  /** For each request, whether its preview, list, or Visual view was chosen, or its text. */
  const [previews, setPreviews] = useState<Record<string, boolean>>({})
  /** The requests whose response text shows as it came. */
  const [raw, setRaw] = useState<Record<string, boolean>>({})

  /** The entry of the Timeline in the window. */
  const [entry, setEntry] = useState<string | null>(null)
  /** Those of it to compare. */
  const [picked, setPicked] = useState<string[]>([])
  /** Opens a request from the activity of its folder, or one of its sends. */
  const openActivity = (id: string, entry?: string) => {
    if (entry) openTab(id, { responseTab: "timeline" })
    setEntry(entry ?? null)
    setPane(entry ? "response" : "url")
    workspace.select(id)
  }

  /** The request as it was when its Edit dialog opened, for the version. */
  const editing = useRef(current)
  if (dialog !== "edit") editing.current = current

  // A transition starts a frame later, when a second key may have come.
  const shownLayout = useRef(layout)
  shownLayout.current = layout
  const layoutLabel =
    layout === "stacked" ? "Put the panes side by side" : "Stack the panes"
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
  /** Only to render again what reads the colors of the page, such as their names. */
  const [, setShownColors] = useState("")
  // The pickers preview themes and modes; closing one brings the saved ones back.
  useEffect(() => {
    if (picker === "themes" || picker === "modes") return
    const show = () => {
      applyTheme(theme, theme_mode)
      setShownColors(`${theme} ${theme_mode} ${systemLight().matches}`)
    }
    show()
    const system = systemLight()
    system.addEventListener("change", show)
    return () => system.removeEventListener("change", show)
  }, [theme, theme_mode, picker])

  useEffect(() => onQuitRequest(() => setDialog("quit")), [])
  const update = useUpdate({
    say: setNotice,
    restart: () => setDialog("update"),
  })
  const news = useNews(settings.version, setNotice)
  // The dialog takes the focus from a setting, which saves it.
  useEffect(() => {
    if ((dialog !== "quit" && dialog !== "update") || losesChanges) return
    setDialog(null)
    if (dialog === "quit") quit()
    else void update.install()
  }, [dialog, losesChanges])

  const activePane =
    current || folder || repair.current || environments.current || inCollection
      ? pane
      : inRunner
        ? // Without an open result, there is no pane beside the list.
          pane === "response" && !(runner.tab === "Results" && runner.open)
          ? "request"
          : pane
        : "sidebar"
  /** Part of a response, which still arrives. */
  const partial = current?.sending?.response
  const response = partial ?? current?.result?.response
  const file = response?.file
  const formatted = useMemo(
    () =>
      response?.body && !partial && !response.file?.details
        ? formatBody(response.body, response.headers)
        : undefined,
    [response, partial],
  )
  const view = bodyView(response, {
    formatted,
    chosen: previews[key],
    raw: raw[key],
    live: !!partial,
  })
  const query = useJsonPath(
    view.preview || view.list || view.visual ? undefined : response,
    !!partial || !!response?.bodyTruncated,
  )
  const tab = tabText(
    responseTab,
    response,
    partial ? { network: partial.network } : current?.result,
  )
  /** Whether the keys work on the body. */
  const inBody = activePane === "response" && responseTab === "Body"
  // The response text, while its pane is the active one and shows it.
  const bodyText =
    inBody && !view.preview && response?.bodyKind !== "binary"
      ? response?.body
      : undefined
  /** Opens the filter of the body, or the search of its text. */
  const searchPane = (text = false) => {
    const root = document.querySelector<HTMLElement>('[data-pane="response"]')!
    const filter = root.querySelector<HTMLElement>(
      '[data-action="response_query"]',
    )
    if (!filter || (text && root.querySelector(":scope > .editor")))
      return searchEditor(root)
    // The button opens the field, which then takes the focus.
    filter.click()
    filter.focus()
  }

  // A response that still arrives is a new object each time, with the same headers.
  const copySource = response?.headers ?? current?.result
  const copied =
    lastCopy?.of === copySource && lastCopy?.tab === responseTab
      ? lastCopy.what
      : undefined
  const savedFile =
    response && saves.find((it) => it.response.deref() === response)?.path
  /** Says what went wrong with a file, over the panes. */
  const report = (action: Promise<unknown>) =>
    void action.catch((error) =>
      setNotice({ text: message(error), error: true }),
    )
  /** The open collection, one of its folders, or the folder of the settings. */
  const openInEditor = (folder: { dir?: string; path?: string }) =>
    report(call("openInEditor", folder))
  const copyBody = async () => {
    if (!response) return
    // Like in the terminal app, a filtered text copies what it shows.
    const text = query?.text ?? response.body
    if (text) await navigator.clipboard.writeText(text)
    else {
      if (!file) return
      if (file.copyError) throw new Error(file.copyError)
      await copyLater(call("responseBytes", { dir, id: selectedId! }))
    }
    setLastCopy({ of: copySource, tab: "Body", what: "response_copy_body" })
  }
  const copyDetails = async () => {
    if (!file?.details) return
    await navigator.clipboard.writeText(file.details)
    setLastCopy({
      of: copySource,
      tab: "Body",
      what: "response_copy_metadata",
    })
  }
  const copyTab = async () => {
    if (!tab) return
    await navigator.clipboard.writeText(tab.text())
    setLastCopy({
      of: copySource,
      tab: responseTab,
      what: "response_copy_body",
    })
  }
  const saveFile = async () => {
    if (!file?.complete) return
    const path = await saveResponse({ dir, id: selectedId! }, file.name)
    if (!path) return
    // The file no longer has what another response saved there.
    setSaves((all) => [
      { response: new WeakRef(response!), path },
      ...all.filter(
        (it) => it.path !== path && it.response.deref() !== response,
      ),
    ])
    setNotice({ text: `Saved ${path}` })
  }
  const openFile = async () => {
    if (savedFile) await call("openResponse", { dir, id: selectedId! })
  }
  const switchView = () => {
    if (!view.other) return
    flushSync(() =>
      setPreviews((all) => ({ ...all, [key]: isRich(view.other) })),
    )
    // What had the focus can be gone; the keys go on in the new view.
    if (document.activeElement === document.body) enterPane("response")
  }
  const switchFormat =
    !view.format || view.visual || query?.text !== undefined
      ? undefined
      : () => setRaw((all) => ({ ...all, [key]: view.format === "raw" }))
  /** The value at the cursor of the body, for its checks. */
  const checked = useRef<CheckedValue>(undefined)
  const [canCheck, setCanCheck] = useState(false)
  // The same function always, because a new one would set up the editor again.
  const [tellValue] = useState(() => (value?: CheckedValue) => {
    checked.current = value
    setCanCheck(!!value)
  })
  const [checkMenu, setCheckMenu] = useState<{
    at: DOMRect
    value: CheckedValue
  }>()
  /** Adds a row to a tab of the request, unless it is there, and selects it. */
  const showRow = (
    tab: "Assert" | "Capture",
    at: number,
    change?: Partial<Request>,
  ) => {
    flushSync(() => {
      if (current!.inYaml)
        workspace.updateOpen(requestYaml.show(current!, false))
      if (change) workspace.edit(change)
      openRequestTab(tab)
      setFull(null)
    })
    document
      .querySelectorAll<HTMLElement>('[data-pane="request"] .kv')
      [at]?.focus()
  }
  const addCheck = (check: ResponseAssertion) => {
    const { assertions = [] } = current!.draft
    const same = assertions.findIndex(
      (it) =>
        it.expression === check.expression &&
        it.operator === check.operator &&
        it.value === check.value &&
        it.enabled !== false,
    )
    if (same >= 0) return showRow("Assert", same)
    showRow("Assert", assertions.length, {
      assertions: [...assertions, check],
    })
  }
  const addCapture = ({ expression, name }: CheckedValue) => {
    const { captures = {} } = current!.draft
    showRow("Capture", Object.keys(captures).length, {
      captures: {
        ...captures,
        [freeName(name, captures)]: { value: expression, enabled: true },
      },
    })
  }
  /** The filter is only in the source, and opens with the next render of that. */
  const latestQuery = useRef(query)
  latestQuery.current = query
  const filterBy = ({ expression }: CheckedValue) => {
    if (view.visual) switchView()
    latestQuery.current?.setPath(jsonPathOf(expression))
  }
  const responseActions: ResponseActions = {
    view,
    query,
    check: canCheck
      ? (at) => checked.current && setCheckMenu({ at, value: checked.current })
      : undefined,
    tab,
    saved: savedFile,
    copied,
    run: {
      save: () => report(saveFile()),
      open: () => report(openFile()),
      copy: () => report(copyBody()),
      copyDetails: () => report(copyDetails()),
      switchView,
      switchFormat,
      copyTab: () => report(copyTab()),
    },
    withKey,
  }
  const saySaved = (saving: Promise<string | null>) =>
    report(saving.then((path) => path && setNotice({ text: `Saved ${path}` })))
  const exportEntry = (entry: TimelineEntry) =>
    saySaved(saveEntry(dir, selectedId!, entry))
  /** Whether the open Activity tab has something to export. */
  const [hasActivity, setHasActivity] = useState(false)
  const exportActivity = () =>
    saySaved(
      saveActivity(
        activityParams(dir, folder!.folder.path, environment, collection!.tree),
      ),
    )
  /** Whether the cursor of a body or its selected row has a long value. */
  const [atValue, setAtValue] = useState<AtValue>()
  const requestName = current?.request.name ?? "response"
  const valueSteps = {
    copy: async ({ value }) => {
      await navigator.clipboard.writeText(value)
      return true
    },
    save: async (value) => {
      const path = await saveValue(value.value, valueFile(value, requestName))
      if (path) setNotice({ text: `Saved ${path}` })
      return !!path
    },
  } satisfies Partial<ValueActions>
  const latestSteps = useRef({ valueSteps, withKey, report })
  latestSteps.current = { valueSteps, withKey, report }
  /** The same object always, because a new one would close the values of an editor. */
  const [valueActions] = useState<ValueActions>(() => {
    const step =
      (what: "copy" | "save"): ValueActions["copy"] =>
      async (value) => {
        const { valueSteps, report } = latestSteps.current
        const done = valueSteps[what](value)
        report(done)
        return done.catch(() => false)
      }
    return {
      copy: step("copy"),
      save: step("save"),
      atValue: setAtValue,
      withKey: (...label) => latestSteps.current.withKey(...label),
    }
  })
  const setFontSize = (size: number) => {
    const { min, max } = FONT_SIZE
    const gui_font_size = Math.min(max, Math.max(min, size))
    if (gui_font_size !== settings.gui_font_size) configure({ gui_font_size })
  }
  /** The variable without a value that gets one, and where it is on the screen. */
  const [defining, setDefining] = useState<{ name: string; at: DOMRect }>()
  /** The one at the cursor. */
  const [missing, setMissing] = useState<string>()
  // The same object always, because a new one would set up every editor again.
  const [defineMissing] = useState<DefineVariable>(() => ({
    open: (name, at) => setDefining({ name, at }),
    atCursor: setMissing,
  }))
  const toggleSidebar = () => {
    setSidebarHidden(!sidebarHidden)
    if (pane === "sidebar") setPane("url")
  }
  useEffect(() => setFull(null), [key])
  const canExpand =
    !!current && (activePane === "request" || activePane === "response")
  const showOnly = (only: Pane | null) => {
    setFull(only)
    if (only) setPane(only)
  }
  const toggleFull = () => {
    if (full) setFull(null)
    else if (canExpand) setFull(activePane)
  }

  /** Puts the YAML of the request or folder in the place of its form, or takes it away. */
  const showYaml = (inYaml: boolean) => {
    try {
      const show = () => {
        if (folder) folders.updateOpen(folderYaml.show(folder, inYaml))
        else if (current)
          workspace.updateOpen(requestYaml.show(current, inYaml))
        setFull(null)
      }
      flushSync(show)
      // After its menu, which gives the focus back to its button.
      queueMicrotask(() => enterPane("request"))
    } catch (error) {
      setNotice({ text: message(error), error: true })
    }
  }
  const openItem = folder ?? current
  const inChanges =
    settings.gui_git_changes && !!current && !folder && changesOf === key
  const toggleYaml = () => {
    if (inChanges) {
      flushSync(() => setChangesOf(undefined))
      if (openItem?.inYaml) return void enterPane("request")
    }
    if (openItem?.yaml?.problem) setDialog("leave-yaml")
    else if (openItem) showYaml(!openItem.inYaml)
  }
  const yaml: YamlView = {
    isOpen: !!openItem?.inYaml && !inChanges,
    file: folder ? `${folder.folder.path}/folder.yml` : `${selectedId}.yml`,
    text: !openItem?.inYaml
      ? ""
      : folder
        ? folderYaml.text(folder)
        : requestYaml.text(current!),
    problem: openItem?.yaml?.problem,
    type: (text) =>
      folder
        ? folders.updateOpen(folderYaml.type(folder, text))
        : workspace.updateOpen(requestYaml.type(current!, text)),
    toggle: toggleYaml,
    label: openItem?.inYaml && !inChanges ? "Close YAML" : "Edit YAML",
    shortcut: labelOf("request_edit_yaml"),
  }

  const inDocs =
    (folder ? folders.tab : REQUEST_TAB_KINDS[requestTab]) === "documentation"
  /** The tab that the documentation took the place of. */
  const beforeDocs = useRef<Record<string, RequestTab | FolderFieldKind>>({})
  const docs: DocumentationView = {
    isOpen: inDocs && !yaml.isOpen && !inChanges,
    filled: !!openItem?.draft.description?.trim(),
    label:
      inDocs && !yaml.isOpen && !inChanges
        ? "Close documentation"
        : "Documentation",
    toggle: () => {
      if (!openItem || yaml.isOpen) return
      if (inChanges) {
        flushSync(() => setChangesOf(undefined))
        if (inDocs || openItem.inYaml) return void enterPane("request")
      }
      const at = folder ? `${dir}\n${folder.folder.path}/` : key
      const { tab } = folders
      flushSync(() => {
        if (inDocs) {
          const back = beforeDocs.current[at]
          if (folder) folders.openTab((back as FolderFieldKind) ?? "meta")
          else openRequestTab((back as RequestTab) ?? "Headers")
        } else {
          beforeDocs.current[at] = folder ? tab : requestTab
          if (folder) folders.openTab("documentation")
          else openRequestTab("Documentation")
        }
        if (full === "response") setFull(null)
      })
      // After its menu, which gives the focus back to its button.
      queueMicrotask(() => enterPane("request"))
    },
  }

  const openEditor = () => {
    if (!collection) return
    if (!inEditor) flushSync(environments.open)
    if (!enterPane("sidebar")) enterPane("request")
  }
  /** Opens the environment editor at the value of a variable. */
  const openVariable = async (name: string) => {
    await environments.openVariable(name)
    const rows = document.querySelectorAll('[data-pane="request"] .kv')
    ;[...rows]
      .find(
        (row) => row.querySelector<HTMLInputElement>(".key")?.value === name,
      )
      ?.querySelector<HTMLElement>('[aria-label="Value"]')
      ?.focus()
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
  /** The name for the new collection, and the folder that can become one. */
  const [newName, setNewName] = useState("")
  const [foundFolder, setFoundFolder] = useState<FoundFolder>()
  const newCollection = (name = "") => {
    setNewName(name)
    setDialog("new-collection")
  }
  /** Opens a collection that noodle added to the list. */
  const openListed = async (path: string) =>
    switchCollection(await workspace.listed(path))
  const createCollection = async (name: string, folder: string) =>
    openListed((await call("createCollection", { name, folder })).path)
  const makeCollection = async (path: string) =>
    openListed((await call("initCollection", { path })).path)
  /** Opens the collection in a folder, or asks whether to make one of it. */
  const openFolder = (path: string) =>
    report(
      call("openFolder", { path }).then(async ({ path, preview }) => {
        if (!preview) return openListed(path)
        setFoundFolder({ path, preview })
        setDialog("make-collection")
      }),
    )
  const chooseFolder = () =>
    report(
      pickFile(undefined, "folder").then((path) => path && openFolder(path)),
    )
  const closeEditor = () =>
    leave(() => {
      flushSync(environments.close)
      if (!enterPane("sidebar")) enterPane("url")
    })
  /** The settings of the collection, for when its row is out of view. */
  const openCollection = () =>
    leave(() => {
      flushSync(selectCollection)
      enterPane("request")
    })
  /** As it was, or with only the requests of a folder. */
  const openRunner = (folder?: string) =>
    leave(() => {
      flushSync(() => workspace.selectRunner(folder))
      enterPane("request")
    })
  /** Whether a result of the run shows beside the list. */
  const inResult = inRunner && runner.tab === "Results" && !!runner.open
  const closeResult = () => {
    const row = document.querySelector<HTMLElement>(
      '.ran [aria-current="true"]',
    )
    flushSync(() => runner.openRow())
    row?.focus()
  }
  /** Closes the runner or the settings of the collection. */
  const goBack = () => {
    flushSync(workspace.goBack)
    void (enterPane("sidebar") || enterPane("url") || enterPane("request"))
  }
  /** Opens a file that noodle cannot read, for its text. */
  const fixFile = (file: string) => {
    flushSync(() => workspace.selectFile(file))
    enterPane("request")
  }
  /** What a run cannot read, or would miss because it is not saved. */
  const runBlockers: { name: string; broken?: boolean; open: () => void }[] = [
    ...(collection?.problems ?? []).map(({ file }) => ({
      name: file,
      broken: true,
      open: () => fixFile(file),
    })),
    ...unsaved
      .filter(({ key }) =>
        key.replace(/^(folder|file) /, "").startsWith(`${dir}\n`),
      )
      // Already there as a file with a problem.
      .filter(
        ({ key }) =>
          !collection?.problems.some(
            ({ file }) => key === `file ${dir}\n${file}`,
          ),
      )
      .map(({ key, name }) => ({
        name,
        open: () => {
          const path = key.slice(key.indexOf("\n") + 1)
          if (key.startsWith("file ")) fixFile(path)
          else if (key.startsWith("folder ")) workspace.selectFolder(path)
          else workspace.select(path)
        },
      })),
    ...(environment && environments.isDirty(environment)
      ? [
          {
            name: environment,
            open: () => environments.select(environment),
          },
        ]
      : []),
    ...(preferences.hasRefused(dir)
      ? [{ name: "Collection settings", open: openCollection }]
      : []),
    ...(preferences.hasRefused("")
      ? [{ name: "Proxy settings", open: () => preferences.open("proxy") }]
      : []),
  ]
  const canRun = runner.isReady && !preferences.saving && !runBlockers.length
  const startOrStopRun = () => {
    if (runner.running) return runner.stop()
    // A move gives the requests other IDs.
    if (!canRun || workspace.isMoving()) return
    flushSync(runner.start)
    setPane("request")
  }
  const openJar = () =>
    leave(() => {
      flushSync(() => {
        selectCollection()
        preferences.openTab("Cookies")
      })
      enterPane("request")
    })
  /** The auth of a folder, or with "" that of the collection. */
  const openAuth = async (path: string) => {
    let read: void | Promise<unknown> = undefined
    flushSync(() => {
      if (path) return void (read = workspace.selectFolder(path, "auth"))
      selectCollection()
      preferences.openTab("Auth")
    })
    if (enterPane("request")) return
    await read
    // Unless the user went somewhere else meanwhile.
    if (document.activeElement === document.body) enterPane("request")
  }
  /** What has the open tab of the auth or a script: a request, a folder, or the collection. */
  const owner: {
    id: string
    auth?: Auth
    tab: string
    fields?: ScriptFields
  } | null = inEditor
    ? null
    : inCollection
      ? {
          id: "",
          auth: preferences.collection?.auth,
          tab: preferences.tab,
          fields: preferences.collection,
        }
      : folder
        ? {
            id: folder.folder.path,
            auth: folder.draft.auth,
            tab: folders.tab,
            fields: folder.draft,
          }
        : current
          ? {
              id: selectedId!,
              auth: current.draft.auth ?? { type: "inherit" },
              tab: REQUEST_TAB_KINDS[requestTab],
              fields: current.draft,
            }
          : null
  const authType =
    owner?.auth?.type === "inherit"
      ? inheritedAuth(collection?.auths ?? {}, owner.id)?.type
      : owner?.auth?.type
  const token = useToken(
    owner?.auth && authType === "oauth2"
      ? { dir, id: owner.id, auth: owner.auth, environment }
      : undefined,
    owner?.tab.toLowerCase() === "auth" && !yaml.isOpen,
    current?.result,
    copyLater,
    report,
  )
  const phase =
    owner && !yaml.isOpen
      ? (scriptPhase(owner.tab) ??
        SCRIPT_TABS.find(({ label }) => label === owner.tab)?.phase)
      : undefined
  const scriptSource = phase ? scriptText(owner!.fields ?? {}, phase) : ""
  /** Of the open tab: the file with the script, and whose scripts run before it. */
  const script = {
    file: isExternalScriptSource(scriptSource) ? scriptSource : undefined,
    before:
      phase && current && !inCollection
        ? scriptsBefore(collection?.scripts ?? {}, selectedId!, phase).map(
            ({ path, name }) => ({ path, name: path ? name : collectionName }),
          )
        : [],
  }
  /** The script of the same phase of a folder, or with "" that of the collection. */
  const openScript = (path: string) => {
    const { id, label } = SCRIPT_TABS.find((tab) => tab.phase === phase)!
    flushSync(() => {
      if (path) return workspace.selectFolder(path, id)
      selectCollection()
      preferences.openTab(label)
    })
    enterPane("request")
  }
  /** Where a check or script of a request is written, unless that is gone. */
  const placeOf = (
    id: string,
    { tab, source }: Origin,
  ): (Place & { detail: string }) | undefined => {
    const items = collection?.tree ?? []
    const scope = source?.scope ?? "request"
    const path = source?.scopeId ?? id
    const name =
      scope === "collection"
        ? collectionName
        : scope === "folder"
          ? folderNameAt(items, path)
          : allRequests(items).find((it) => it.id === path)?.name
    if (name === undefined) return
    const label = REQUEST_TABS.find((it) => REQUEST_TAB_KINDS[it] === tab)!
    const isOwn = scope === "request" && path === id
    return {
      title: isOwn ? label : `${label} of ${name}`,
      detail: `${name}, ${label}`,
      open: () => {
        flushSync(() => {
          setPane("request")
          if (scope === "request") return workspace.select(path, tab)
          if (scope === "folder")
            return workspace.selectFolder(path, tab as ScriptField)
          selectCollection()
          preferences.openTab(label as CollectionTab)
        })
        toFocus.current = !enterPane("request")
      },
    }
  }
  /** What opens next gets the focus as soon as it is read. */
  const toFocus = useRef(false)
  const isRead = !!(current || folder)
  useEffect(() => {
    if (!isRead || !toFocus.current) return
    toFocus.current = false
    // Unless the user went somewhere else meanwhile.
    if (document.activeElement === document.body) enterPane("request")
  }, [isRead])
  /** The failures in the open Results tab of a run. */
  const [shownFailures, setFailures] = useState<
    { text: string; origin: Origin; request: string }[]
  >([])
  const failures = shownFailures.flatMap(({ text, origin, request }) => {
    const place = placeOf(request, origin)
    return place ? [{ text, ...place }] : []
  })
  /** Asks which one, unless all are in the same place. */
  const openFailure = () =>
    new Set(failures.map(({ detail }) => detail)).size > 1
      ? setPicker("failures")
      : failures[0]?.open()
  const reloadCollection = async () => {
    if (!(await workspace.refresh())) return
    setNotice({
      text: `Reloaded ${collectionName}${hasUnsaved ? ". Your unsaved changes are still here." : ""}`,
    })
  }
  const installSkill = () =>
    call("installSkill", undefined).then(
      ({ action }) => setNotice({ text: `Noodle skill ${action}` }),
      (error) =>
        setNotice({
          text: `Failed to install Noodle skill: ${message(error)}`,
          error: true,
        }),
    )
  const installCli = () =>
    call("installCli", undefined).then(
      (cli) => setNotice({ text: cliNotice(cli, fromHome), stays: true }),
      (error) =>
        setNotice({
          text: `Failed to install noodle: ${message(error)}`,
          error: true,
        }),
    )
  /** Opens a dialog; these two end in another environment. */
  const ask = (dialog: DialogKind) =>
    dialog === "new-environment" || dialog === "duplicate"
      ? leave(() => setDialog(dialog))
      : setDialog(dialog)
  const saveOpen = () =>
    workspace.isMoving()
      ? undefined
      : inSettings || inCollection
        ? preferences.commitAll()
        : inEditor
          ? saveOrAsk(environments, setDialog)
          : repair.file !== null
            ? repair.save()
            : folder
              ? folders.save()
              : save()
  /** Not another one that opened since, to quit for example. */
  const close = () => {
    setInRoot(false)
    setDialog((open) => (open === dialog ? null : open))
  }
  const createInRoot = (dialog: "new-request" | "new-folder") => {
    setInRoot(true)
    setDialog(dialog)
  }

  const environmentColor = (name?: string) =>
    colorOf(collection?.environments.find((item) => item.name === name)?.color)
  const dirty = inEditor
    ? environments.dirty
    : repair.dirty || folders.dirty || (!!current && isDirty(current))
  const busy = !!current?.sending
  const tree = collection?.tree
  const requestIds = useMemo(
    () => allRequests(tree ?? []).map(({ id }) => id),
    [tree],
  )
  const { statuses, changes: gitChanges } = useMarks({
    dir,
    ids: requestIds,
    loaded: collection,
    status: settings.gui_last_status,
    git: settings.gui_git_changes,
  })
  /** Of this session, or else of the history, which can be off. */
  const statusOf = (id: string) => {
    if (!statuses) return
    const result = opened[keyOf(id)]?.result
    if (result?.response) return result.response.status
    return result?.error && result.status !== "cancelled" ? 0 : statuses[id]
  }
  const changes: ChangesView = {
    isOpen: inChanges,
    isUseful: inChanges || (!!selectedId && !!gitChanges?.[selectedId]),
    toggle: () => {
      flushSync(() => {
        setChangesOf(inChanges ? undefined : key)
        if (full === "response") setFull(null)
      })
      // After its menu, which gives the focus back to its button.
      queueMicrotask(() => enterPane("request"))
    },
    label: inChanges ? "Close changes" : "Show changes",
    title: `Changes since the last commit${current && isDirty(current) ? ", without those not saved yet" : ""}`,
  }
  /** Opens them for a request that may not be the open one. */
  const showChanges = (id: string) => {
    flushSync(() => {
      workspace.select(id)
      setChangesOf(keyOf(id))
      setFull(null)
    })
    // One that is read first gets the focus after that.
    toFocus.current = !enterPane("request")
  }
  const { home } = settings
  const fromHome = (path: string) =>
    path.startsWith(home) && /^[/\\]/.test(path.slice(home.length))
      ? `~${path.slice(home.length)}`
      : path

  return {
    ...workspace,
    editRequest,
    moveItem,
    dialog,
    setDialog,
    close,
    picker,
    setPicker,
    menuAt,
    setMenuAt,
    inRoot,
    createInRoot,
    sidebar,
    setSidebar,
    sidebarHidden,
    setSidebarHidden,
    toggleSidebar,
    defining,
    setDefining,
    missing,
    // Without an environment, nothing would use the value.
    defineMissing: environment ? defineMissing : undefined,
    setFontSize,
    setPane,
    activePane,
    full,
    canExpand,
    toggleFull,
    showOnly,
    focused,
    setFocused,
    jumping,
    setJumping,
    requestTabs,
    requestTab,
    openRequestTab,
    responseTab,
    responseActions,
    inBody,
    setDismissed,
    shownNotice,
    editing,
    keys,
    keyFor,
    labelOf,
    withKey,
    switchLayout,
    layoutLabel,
    response,
    bodyText,
    searchPane,
    yaml,
    docs,
    showYaml,
    openEditor,
    openVariable,
    closeEditor,
    openCollection,
    openJar,
    openAuth,
    token: owner?.auth && authType === "oauth2" ? token : undefined,
    script,
    openScript,
    placeOf,
    failures,
    setFailures,
    openFailure,
    exportEntry,
    exportActivity,
    hasActivity,
    setHasActivity,
    showLastNotice,
    reloadCollection,
    installSkill,
    installCli,
    update,
    news,
    atValue,
    valueActions,
    openInEditor,
    openRunner,
    inResult,
    closeResult,
    goBack,
    runBlockers,
    canRun,
    startOrStopRun,
    collectionName,
    newName,
    newCollection,
    createCollection,
    openFolder,
    chooseFolder,
    foundFolder,
    makeCollection,
    fixFile,
    leaving,
    leave,
    nextCollection,
    switchCollection,
    ask,
    saveOpen,
    environmentColor,
    entry,
    setEntry,
    picked,
    setPicked,
    recent,
    // The text with the problem would lose a new row.
    tellValue: current?.yaml?.problem ? undefined : tellValue,
    checkMenu,
    filterBy,
    setCheckMenu,
    addCheck,
    addCapture,
    report,
    statusOf,
    gitChanges,
    changes,
    showChanges,
    openActivity,
    dirty,
    busy,
    requestIds,
    fromHome,
  }
}

export type AppState = ReturnType<typeof useAppState>
