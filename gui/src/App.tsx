import {
  ChevronDown,
  CodeXml,
  Copy,
  Folder,
  FolderOpen,
  PanelLeft,
  Pencil,
  Trash2,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import type { Method, Request } from "../../src/schema"
import { syncPathParamsWithUrl } from "../../src/ui/urlParams"
import { Select } from "./controls"
import { Dialog } from "./Dialog"
import {
  colorOf,
  EnvironmentDialogs,
  EnvironmentEditor,
  EnvironmentList,
  saveOrAsk,
  useEnvironments,
} from "./Environments"
import {
  call,
  NoodleError,
  onQuitRequest,
  quit,
  sendRequest,
  setUnsaved,
  type Collection,
  type OpenRequest,
  type SendResult,
  type Settings,
  type TabPrefs,
  type TreeItem,
} from "./noodle"
import { searchEditor } from "./CodeEditor"
import { CodeGenerator } from "./CodeGenerator"
import {
  actionNames,
  appKeys,
  keyLabel,
  pressedKey,
  type ActionName,
} from "./keys"
import { Menu } from "./Menu"
import { footerHints, type FocusKind, type Hint } from "./footer"
import {
  enterPane,
  focusKind,
  isTyping,
  TYPE,
  jumpTo,
  navigate,
  noteFocus,
  selectedRow,
  type Pane,
} from "./navigation"
import { Palette, shortMethod, type PaletteItem } from "./Palette"
import { isMac } from "./platform"
import {
  AddressField,
  REQUEST_TAB_KINDS,
  REQUEST_TABS,
  RequestPane,
  UrlField,
  urlPatch,
} from "./RequestPane"
import { RESPONSE_TABS, ResponsePane, type Sending } from "./ResponsePane"
import { Shortcuts } from "./Shortcuts"
import { applyTheme, themeChoices } from "./theme"
import { allRequests, ancestors, folderPaths, parentPath } from "./tree"

interface Open extends OpenRequest {
  draft: Request
  result?: SendResult
  failure?: string
  sending?: Sending
}

const NO_VARIABLES: string[] = []
const DEFAULT_TABS: TabPrefs = { requestTab: "headers", responseTab: "body" }

type DialogKind =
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

type Picker =
  | "commands"
  | "requests"
  | "collections"
  | "environments"
  | "themes"

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

/** A share of the window, within reason. */
const defaultSidebar = () => Math.min(320, Math.max(220, innerWidth * 0.23))

const isDirty = ({ request, draft }: Open) =>
  request !== draft && JSON.stringify(request) !== JSON.stringify(draft)

const EMPTY_REQUEST = { url: "", params: [] } as unknown as Request

export function App({ initial }: { initial: Settings }) {
  const [settings, setSettings] = useState(initial)
  const { theme, layout, collections, keybinds, keybindError } = settings
  const keys = appKeys(keybinds)
  /** The shortcut of an action as text, unless it has none. */
  const keyFor = (name: ActionName) => keys[name][0] && keyLabel(keys[name][0])
  const withKey = (label: string, name: ActionName) =>
    [label, keyFor(name)].filter(Boolean).join("  ")
  const [dir, setDir] = useState(collections[0]?.path ?? "")
  const [collection, setCollection] = useState<Collection | null>(null)
  const [loadError, setLoadError] = useState("")
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Requests opened in this session, with their unsaved changes and responses.
  const [opened, setOpened] = useState<Record<string, Open>>({})
  const [openError, setOpenError] = useState("")
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()
  const [dismissed, setDismissed] = useState<string>()
  // Stays while requests open and close, until it is read or the file is fixed.
  const shownNotice =
    notice ??
    (keybindError && keybindError !== dismissed
      ? { text: keybindError, error: true }
      : undefined)
  const [dialog, setDialog] = useState<DialogKind | null>(null)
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
  const [tabs, setTabs] = useState<Record<string, TabPrefs>>({})
  const openTabs = tabs[selectedId ?? ""] ?? DEFAULT_TABS
  // The terminal app has more tabs; they stay saved until another one opens.
  const requestTab =
    REQUEST_TABS.find(
      (tab) => REQUEST_TAB_KINDS[tab] === openTabs.requestTab,
    ) ?? "Headers"
  const responseTab =
    RESPONSE_TABS.find((tab) => tab.toLowerCase() === openTabs.responseTab) ??
    "Body"
  /** The response whose body was copied last. */
  const [copied, setCopied] = useState<object>()

  const keyOf = (id: string) => `${dir}\n${id}`
  const key = selectedId === null ? "" : keyOf(selectedId)
  const environment = collection?.environment
  const environments = useEnvironments({
    dir,
    names: collection?.environments.map(({ name }) => name) ?? [],
    active: environment,
    reload: () => reload(),
    say: (text, error) => setNotice({ text, error }),
  })
  /** The environment editor takes the place of the requests. */
  const inEditor = environments.name !== null
  const current: Open | undefined = inEditor ? undefined : opened[key]
  const variables = environment
    ? collection.environments.find(({ name }) => name === environment)
        ?.variables
    : NO_VARIABLES

  const update = (target: string, change: (open: Open) => Partial<Open>) =>
    setOpened((all) =>
      all[target]
        ? { ...all, [target]: { ...all[target], ...change(all[target]) } }
        : all,
    )
  const edit = (patch: Partial<Request>) =>
    update(key, ({ draft }) => ({ draft: { ...draft, ...patch } }))

  // In order, so that the last change wins.
  const remembered = useRef(Promise.resolve())
  const remember = (
    change: Omit<Parameters<typeof call<"remember">>[1], "dir">,
  ) => {
    remembered.current = remembered.current
      .then(() => call("remember", { dir, ...change }))
      .catch(() => {})
  }
  const openTab = (id: string, change: Partial<TabPrefs>) => {
    const next = { ...DEFAULT_TABS, ...tabs[id], ...change }
    setTabs((all) => ({ ...all, [id]: next }))
    remember({ tabs: { [id]: next } })
  }

  // Without a key while the environment editor covers the request.
  const now = { dir, selectedId, opened, key: current && key }
  const latest = useRef(now)
  latest.current = now
  /** The request as it was when its Edit dialog opened, for the version. */
  const editing = useRef(current)
  if (dialog !== "edit") editing.current = current

  // ── Settings shared with the TUI ────────────────────────────────────
  // Writes run in order, and a read that a write overtook is out of date.
  const writes = useRef({ count: 0, last: Promise.resolve() })
  const store = (write: () => Promise<unknown>) => {
    writes.current.count++
    writes.current.last = writes.current.last.then(write).then(
      () => {},
      (error) => {
        setNotice({ text: message(error), error: true })
        // Shows what is saved, once the later writes are done too.
        void refreshRef.current()
      },
    )
  }
  const configure = (change: Partial<Pick<Settings, "theme" | "layout">>) => {
    setSettings((all) => ({ ...all, ...change }))
    store(() => call("configure", change))
  }
  const switchLayout = () =>
    configure({ layout: layout === "stacked" ? "side-by-side" : "stacked" })
  const switchEnvironment = (name?: string) => {
    setCollection((open) => open && { ...open, environment: name })
    store(() => call("setEnvironment", { dir, environment: name }))
  }
  // The theme picker previews themes; closing it brings the saved one back.
  useEffect(() => {
    if (picker !== "themes") applyTheme(theme)
  }, [theme, picker])

  // ── Collection ──────────────────────────────────────────────────────
  const reload = async () => {
    await writes.current.last
    const { count } = writes.current
    const loaded = await call("open", { dir })
    if (latest.current.dir === dir) {
      setCollection((open) =>
        open && count !== writes.current.count
          ? { ...loaded, environment: open.environment }
          : loaded,
      )
      setLoadError("")
    }
    return loaded
  }

  useEffect(() => {
    if (!dir) return
    setCollection(null)
    setLoadError("")
    setSelectedId(null)
    environments.close()
    reload().then(
      (loaded) => {
        if (latest.current.dir !== dir) return
        setExpanded(new Set(loaded.expandedFolders))
        setTabs(loaded.tabs)
        const last = loaded.lastRequest
        if (last && allRequests(loaded.tree).some(({ id }) => id === last))
          select(last)
      },
      (error) => latest.current.dir === dir && setLoadError(message(error)),
    )
  }, [dir])

  /** Counts the finished saves. */
  const saves = useRef(0)
  /** Reads a request; unsaved changes always win over the file. */
  async function read(id: string): Promise<void> {
    const target = keyOf(id)
    const before = saves.current
    const file = await call("get", { dir, id })
    // It may hold what the file had before a save.
    if (before !== saves.current)
      return latest.current.selectedId === id ? read(id) : undefined
    setOpened((all) => {
      const open = all[target]
      if (open && (isDirty(open) || open.version === file.version)) return all
      return { ...all, [target]: { ...open, ...file, draft: file.request } }
    })
  }

  function select(id: string) {
    environments.close()
    setSelectedId(id)
    setOpenError("")
    setNotice(undefined)
    setExpanded((all) => new Set([...all, ...ancestors(id)]))
    remember({ lastRequest: id })
    read(id).catch(
      (error) =>
        latest.current.selectedId === id && setOpenError(message(error)),
    )
  }

  // The terminal app, an editor, or git may have changed the files meanwhile.
  const refresh = async () => {
    try {
      await writes.current.last
      const { count } = writes.current
      const shared = await call("settings", undefined)
      if (count === writes.current.count) setSettings(shared)
      if (!dir) return setDir(shared.collections[0]?.path ?? "")
      const { tree, environments: listed } = await reload()
      await environments.refresh(listed.map(({ name }) => name))
      if (selectedId && allRequests(tree).some(({ id }) => id === selectedId))
        await read(selectedId)
    } catch (error) {
      setNotice({ text: message(error), error: true })
    }
  }
  const refreshRef = useRef(refresh)
  refreshRef.current = refresh
  useEffect(() => {
    const onFocus = () => void refreshRef.current()
    window.addEventListener("focus", onFocus)
    return () => window.removeEventListener("focus", onFocus)
  }, [])

  // ── Request actions ─────────────────────────────────────────────────
  // A held key repeats, and the second save would find a changed file.
  const saving = useRef(new Set<string>())
  async function save(overwrite = false) {
    if (!current || (!isDirty(current) && !overwrite)) return
    if (saving.current.has(key)) return
    const { draft, version } = current
    saving.current.add(key)
    try {
      const file = await call("save", {
        dir,
        request: draft,
        ...(!overwrite && { version }),
      })
      saves.current++
      update(key, (open) => ({
        ...file,
        // Keep what was typed while saving.
        draft: open.draft === draft ? file.request : open.draft,
      }))
      setNotice({ text: `Saved ${draft.name}` })
      await reload()
    } catch (error) {
      const conflict = error instanceof NoodleError && error.code === "conflict"
      // The dialog is about the open request.
      if (conflict && latest.current.key === key) setDialog("conflict")
      else {
        const text = conflict
          ? `${draft.name} changed on disk, so it is not saved`
          : message(error)
        setNotice({ text, error: true })
      }
    } finally {
      saving.current.delete(key)
    }
  }

  async function send() {
    if (!current || current.sending) return
    const { id, result } = sendRequest(
      {
        dir,
        request: current.draft,
        ...(environment && { environment }),
      },
      ({ status, bytes }) =>
        update(key, () => ({ sending: { id, status, bytes } })),
    )
    setNotice(undefined)
    update(key, () => ({
      sending: { id },
      result: undefined,
      failure: undefined,
    }))
    const outcome = await result.then(
      (value) => ({ result: value }),
      (error) => ({ failure: message(error) }),
    )
    update(key, () => ({ sending: undefined, ...outcome }))
    // The request may have saved variables to the environment.
    await reload().catch(() => {})
  }

  const cancel = () =>
    current?.sending && void call("cancel", { id: current.sending.id })

  const forget = (id: string) =>
    setOpened(({ [keyOf(id)]: _, ...rest }) => rest)

  async function create(values: Record<string, string>, source?: Request) {
    const { id } = await call("create", {
      dir,
      folder: source ? parentPath(source.id) : values.folder!,
      name: values.name!,
      request: source
        ? source
        : {
            method: values.method as Method,
            ...urlPatch(EMPTY_REQUEST, values.url!),
          },
    })
    await reload()
    select(id)
  }

  async function editRequest(values: Record<string, string>) {
    const { request, draft, version } = editing.current!
    const method = values.method as Method
    const url = values.url!
    const { id, warning } = {
      warning: undefined,
      ...(await call("rename", {
        dir,
        id: selectedId!,
        name: values.name!,
        folder: values.folder!,
        request: { method, ...urlPatch(request, url) },
        version,
      })),
    }
    const file = await call("get", { dir, id })
    setOpened(({ [key]: open, ...rest }) => ({
      ...rest,
      [keyOf(id)]: {
        ...open,
        ...file,
        // The other changes stay unsaved.
        draft: isDirty(editing.current!)
          ? {
              ...draft,
              id,
              name: file.request.name,
              method,
              ...urlPatch(draft, url),
            }
          : file.request,
      },
    }))
    await reload()
    if (id !== selectedId) openTab(id, openTabs)
    setSelectedId(id)
    setExpanded((all) => new Set([...all, ...ancestors(id)]))
    remember({ lastRequest: id })
    setNotice({ text: warning ?? `Saved ${file.request.name}` })
  }

  async function remove() {
    await call("remove", { dir, id: selectedId! })
    setSelectedId(null)
    forget(selectedId!)
    // A new request with its name starts on the first tabs.
    openTab(selectedId!, DEFAULT_TABS)
    await reload()
  }

  // ── Unsaved changes and shortcuts ───────────────────────────────────
  const unsaved = Object.entries(opened).filter(([, open]) => isDirty(open))
  const hasUnsaved = unsaved.length + environments.unsaved.length > 0
  useEffect(() => setUnsaved(hasUnsaved), [hasUnsaved])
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
  const discardRequests = () => {
    for (const [target] of unsaved)
      update(target, ({ request }) => ({ draft: request }))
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
  /** In the menus, so that the mouse can also leave the editor. */
  const editorItem = inEditor
    ? { label: "Close environments", run: closeEditor }
    : {
        label: "Edit environments",
        shortcut: keyFor("env_editor"),
        run: openEditor,
      }
  const saveOpen = () =>
    inEditor ? saveOrAsk(environments, setDialog) : save()
  const variableRow = () =>
    inEditor && activePane === "request" ? selectedRow() : null

  /** The place of a row among those that are part of the draft. */
  const namedIndex = (row: Element) =>
    [...row.parentElement!.querySelectorAll('[data-kept="true"]')].indexOf(row)
  /** The form field of a selected row; the row for a new one has none. */
  const formIndex = (row: Element) => {
    const { bodyType, formData = [] } = current!.draft
    if (requestTab !== "Body" || bodyType !== "multipart") return -1
    const index = namedIndex(row)
    return index < formData.length ? index : -1
  }
  const revertRow = (row: HTMLElement) => {
    const remove = row.querySelector<HTMLElement>(".remove:enabled")
    if (inEditor) return remove?.click()
    const saved = current!.request
    const { field } = row.dataset
    if (field === "body") {
      const { body, bodyType, formData, filePath } = saved
      return edit({ body, bodyType, formData, filePath })
    }
    if (field) return edit({ [field]: saved[field as keyof Request] })
    if (requestTab !== "Path") return remove?.click()
    const name = row.querySelector<HTMLInputElement>("input.mono")!.value
    const value = saved.pathParams?.find((it) => it.name === name)?.value ?? ""
    edit({
      pathParams: syncPathParamsWithUrl(
        current!.draft.pathParams ?? [],
        current!.draft.url,
      ).map((it) => (it.name === name ? { ...it, value } : it)),
    })
  }

  /** Where a key works, for those that do not work everywhere. */
  const works: Partial<Record<ActionName, (typing: boolean) => boolean>> = {
    env_picker: () =>
      activePane === "sidebar" || keys.env_picker[0]!.length > 1,
    env_save: () => inEditor,
    env_new: () => inEditor,
    env_clone: () => inEditor,
    env_delete: (typing) => inEditor && !typing,
    env_secret: () => !!variableRow(),
    env_reveal: () => !!variableRow(),
    request_new: () => !inEditor,
    folder_new: () => !inEditor,
    request_edit_overlay: () => !inEditor,
    request_delete: (typing) => !typing && !inEditor,
    response_query: () => !!bodyText,
    browse_delete: () => activePane === "request" && !!selectedRow(),
    browse_toggle_form_type: () =>
      !!current &&
      activePane === "request" &&
      !!selectedRow() &&
      formIndex(selectedRow()!) >= 0,
    browse_revert_all: (typing) =>
      inEditor
        ? environments.dirty
        : !typing &&
          // The sidebar too, whose menu shows the key.
          (activePane === "request" || activePane === "sidebar") &&
          !!current &&
          isDirty(current),
    global_undo_all: (typing) => !typing && !inEditor && unsaved.length > 0,
  }

  const run: Record<ActionName, (target: Element) => unknown> = {
    command_palette: () => setPicker("commands"),
    request_find: (target) => {
      const editor = target.closest<HTMLElement>(".editor")
      if (editor) searchEditor(editor.parentElement!)
      else if (bodyText) searchPane()
      else if (collection) setPicker("requests")
    },
    collection_switcher: () => setPicker("collections"),
    env_picker: () => collection && setPicker("environments"),
    env_cycle: () => {
      const names = collection?.environments.map(({ name }) => name) ?? []
      if (!names.length) return
      switchEnvironment(
        names[(names.indexOf(environment ?? "") + 1) % names.length],
      )
    },
    env_editor: openEditor,
    env_save: saveOpen,
    env_new: () => ask("new-environment"),
    env_clone: () => environments.current && ask("duplicate"),
    env_delete: () => environments.current && setDialog("delete"),
    env_secret: () => {
      const { rows } = environments.current!.draft
      const index = namedIndex(variableRow()!)
      environments.edit({
        rows: rows.map((row, i) =>
          i === index
            ? { ...row, type: row.type === "secret" ? "text" : "secret" }
            : row,
        ),
      })
    },
    env_reveal: () =>
      variableRow()!.querySelector<HTMLElement>(".eye:enabled")?.click(),
    theme_picker: () => setPicker("themes"),
    help_toggle: () => setDialog("shortcuts"),
    request_send: () => send(),
    request_save: () => save(),
    request_new: () => collection && setDialog("new-request"),
    folder_new: () => collection && setDialog("new-folder"),
    request_edit_overlay: () => current && !busy && setDialog("edit"),
    request_clone: () => current && setDialog("duplicate"),
    request_delete: () => current && !current.sending && setDialog("delete"),
    // Only the JSON body has this button.
    editor_format: () =>
      document.querySelector<HTMLElement>('[data-action="format"]')?.click(),
    response_copy_body: copyBody,
    response_query: searchPane,
    browse_delete: () => revertRow(selectedRow()!),
    browse_toggle_form_type: () => {
      const index = formIndex(selectedRow()!)
      edit({
        formData: current!.draft.formData!.map((field, i) =>
          i === index
            ? { ...field, type: field.type === "file" ? "text" : "file" }
            : field,
        ),
      })
    },
    browse_revert_all: () => setDialog("discard"),
    global_undo_all: () => setDialog("discard-all"),
    jump_mode: () => setJumping(true),
    sidebar_toggle: toggleSidebar,
    pane_expand: toggleFull,
    layout_toggle: switchLayout,
  }

  const keyDown = (event: KeyboardEvent) => {
    // AltGr types letters, such as the Polish ń, and also reports Ctrl and Alt.
    if (!isMac && event.getModifierState("AltGraph")) return
    const target = event.target as Element
    const typing = isTyping(target)
    const pressed = pressedKey(event, typing)
    if (jumping && !event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      const letter = event.key.toLowerCase()
      if (letter === "s") flushSync(() => setSidebarHidden(false))
      if (
        letter === "escape" ||
        keys.jump_mode.includes(pressed!) ||
        jumpTo(letter)
      )
        setJumping(false)
      return
    }
    const matches = actionNames.filter(
      (name) =>
        keys[name].includes(pressed!) && (works[name]?.(typing) ?? true),
    )
    // A key of the selected row goes first: Ctrl+T also opens the themes.
    const name = matches.find((name) => works[name]) ?? matches[0]
    if (!name) {
      if (document.querySelector("dialog[open]")) return
      if (event.key === "Escape" && !typing && notice?.error)
        setNotice(undefined)
      else if (
        event.key === "Escape" &&
        !typing &&
        !target.matches(TYPE) &&
        inEditor
      )
        closeEditor()
      else if (!navigate(event, activePane)) return
      // Editors must not handle the key too.
      event.preventDefault()
      event.stopPropagation()
      return
    }
    // Any dialog, palette, or menu, also the list of a Select.
    if (document.querySelector("dialog[open]")) {
      if (dialog !== "shortcuts" || name !== "help_toggle") return
      event.preventDefault()
      return setDialog(null)
    }
    event.preventDefault()
    void run[name](target)
  }
  const keyDownRef = useRef(keyDown)
  keyDownRef.current = keyDown
  useEffect(() => {
    // Capture, so that editors do not handle Send first.
    const onKey = (event: KeyboardEvent) => keyDownRef.current(event)
    window.addEventListener("keydown", onKey, true)
    return () => window.removeEventListener("keydown", onKey, true)
  }, [])

  const toggle = (path: string) => {
    const next = new Set(expanded)
    if (!next.delete(path)) next.add(path)
    setExpanded(next)
    remember({ expandedFolders: [...next] })
  }

  // Errors stay until they are read.
  useEffect(() => {
    if (!notice || notice.error) return
    const timer = setTimeout(() => setNotice(undefined), 4000)
    return () => clearTimeout(timer)
  }, [notice])

  // Clicks count too: Safari's engine does not focus a clicked button.
  const activate = ({
    target,
    type,
  }: {
    target: EventTarget
    type: string
  }) => {
    if (type === "focus") {
      noteFocus(target as Element)
      setFocused(focusKind(target as Element))
    } else setJumping(false)
    const area = (target as Element).closest<HTMLElement>("[data-pane]")
    if (!area) return
    setPane(area.dataset.pane as Pane)
  }

  // ── View ────────────────────────────────────────────────────────────
  const renderTree = (items: TreeItem[], depth = 0) => (
    <ul style={{ "--depth": depth } as React.CSSProperties}>
      {items.map((item) => {
        if (item.type === "request") {
          const open = opened[keyOf(item.id)]
          const method = open?.draft.method ?? item.method
          return (
            <li key={item.id}>
              <button
                className="row"
                aria-current={item.id === selectedId}
                title={item.id}
                onClick={() => select(item.id)}
                onContextMenu={(event) => {
                  event.preventDefault()
                  // The actions work on the open request.
                  if (item.id !== selectedId) select(item.id)
                  setMenuAt({ x: event.clientX, y: event.clientY })
                }}
              >
                <span className={`method ${method}`}>
                  {shortMethod(method)}
                </span>
                <span className="name">{item.name}</span>
                {open && isDirty(open) && (
                  <span
                    className="dot"
                    role="img"
                    aria-label="Unsaved changes"
                    title="Unsaved changes"
                  />
                )}
              </button>
            </li>
          )
        }
        const open = expanded.has(item.path)
        return (
          <li key={item.path}>
            <button
              className="row folder"
              aria-expanded={open}
              onClick={() => toggle(item.path)}
            >
              <ChevronDown size={14} />
              {open ? <FolderOpen /> : <Folder />}
              <span className="name">{item.name}</span>
            </button>
            {open && renderTree(item.children, depth + 1)}
          </li>
        )
      })}
    </ul>
  )

  const nameField = (value = "") => (
    <label>
      <span>Name</span>
      <input
        className="field"
        name="name"
        defaultValue={value}
        required
        autoFocus
      />
    </label>
  )
  const folderField = (name: string) => (
    <label>
      <span>Folder</span>
      <Select
        name={name}
        defaultValue={selectedId ? parentPath(selectedId) : ""}
        options={[
          { id: "", label: "Collection root" },
          ...folderPaths(collection?.tree ?? []).map((path) => ({
            id: path,
            label: path,
          })),
        ]}
      />
    </label>
  )
  const requestFields = (request?: Request) => (
    <>
      {nameField(request?.name)}
      <AddressField request={request} variables={variables} />
      {folderField("folder")}
    </>
  )
  /** Not another one that opened since, to quit for example. */
  const close = () => setDialog((open) => (open === dialog ? null : open))

  const layoutLabel =
    layout === "stacked" ? "Put the panes side by side" : "Stack the panes"
  const collectionName =
    collections.find(({ path }) => path === dir)?.name ??
    (dir || "No collection")
  const environmentColor = (name?: string) =>
    colorOf(collection?.environments.find((item) => item.name === name)?.color)
  const dirty = inEditor ? environments.dirty : !!current && isDirty(current)
  const busy = !!current?.sending
  const footer = footerHints({
    environments: inEditor,
    dirty,
    pane: activePane,
    focus: focused,
    collection: !!collection,
    requestTab,
    bodyType: current?.draft.bodyType,
    responseText: !!bodyText,
    overlay: !!(picker || dialog || menuAt),
    jumping,
  })
  const footerHint = ({ action, key, word, main }: Hint) => {
    const isCopied = action === "response_copy_body" && copied === response
    const label = (
      <span className="label">
        <kbd>{action ? keyFor(action) : key}</kbd> {isCopied ? "copied" : word}
      </span>
    )
    if (!action) return <span key={word}>{label}</span>
    return (
      <button
        key={word}
        className={isCopied ? "s2" : main ? "main" : undefined}
        onClick={() => {
          if (works[action]?.(false) ?? true) void run[action](document.body)
        }}
      >
        {label}
      </button>
    )
  }
  const openActions: {
    label: string
    icon: LucideIcon
    dialog: DialogKind
    off?: boolean
    action?: ActionName
  }[] = [
    // The name of an environment is in its editor.
    ...(inEditor
      ? []
      : [
          {
            label: "Edit",
            icon: Pencil,
            dialog: "edit",
            action: "request_edit_overlay",
            off: !current || busy,
          } as const,
        ]),
    {
      label: "Duplicate",
      icon: Copy,
      dialog: "duplicate",
      off: !current && !environments.current,
      action: inEditor ? "env_clone" : "request_clone",
    },
    ...(inEditor
      ? []
      : [
          {
            label: "Generate code",
            icon: CodeXml,
            dialog: "code",
            off: !current,
          } as const,
        ]),
    {
      label: "Discard changes",
      icon: Undo2,
      dialog: "discard",
      off: !dirty,
      action: "browse_revert_all",
    },
    {
      label: "Delete",
      icon: Trash2,
      dialog: "delete",
      off: (!current && !environments.current) || busy,
      action: inEditor ? "env_delete" : "request_delete",
    },
  ]

  const unsavedNames = (
    <ul>
      {unsaved.map(([target, open]) => (
        <li key={target}>{open.request.name}</li>
      ))}
      {environments.unsaved.map((name) => (
        <li key={`environment ${name}`}>{name} (environment)</li>
      ))}
    </ul>
  )

  const pickers: Record<
    Picker,
    () => {
      placeholder: string
      hint?: string
      items: PaletteItem[]
      onHighlight?: (item: PaletteItem) => void
    }
  > = {
    commands: () => ({
      placeholder: "Search commands",
      items: [
        ...(current || inEditor
          ? [
              busy
                ? { group: "Request", label: "Cancel request", run: cancel }
                : inEditor
                  ? {
                      group: "Environment",
                      label: "New environment",
                      shortcut: keyFor("env_new"),
                      run: () => ask("new-environment"),
                    }
                  : {
                      group: "Request",
                      label: "Send request",
                      shortcut: keyFor("request_send"),
                      run: () => void send(),
                    },
              ...(dirty
                ? [
                    {
                      label: inEditor ? "Save environment" : "Save request",
                      shortcut: keyFor(inEditor ? "env_save" : "request_save"),
                      run: () => void saveOpen(),
                    },
                  ]
                : []),
              ...openActions
                .filter(({ off }) => !off)
                .map(({ label, dialog, action }) => ({
                  label,
                  shortcut: action && keyFor(action),
                  run: () => ask(dialog),
                })),
            ]
          : []),
        ...(collection && !inEditor
          ? [
              {
                group: "Create",
                label: "New request",
                shortcut: keyFor("request_new"),
                run: () => setDialog("new-request"),
              },
              {
                label: "New folder",
                shortcut: keyFor("folder_new"),
                run: () => setDialog("new-folder"),
              },
            ]
          : []),
        ...(collection
          ? [
              {
                group: "Go to",
                label: "Find request",
                shortcut: keyFor("request_find"),
                run: () => setPicker("requests"),
              },
              {
                label: "Switch environment",
                shortcut: keyFor("env_picker"),
                run: () => setPicker("environments"),
              },
              editorItem,
            ]
          : []),
        {
          ...(!collection && { group: "Go to" }),
          label: "Switch collection",
          shortcut: keyFor("collection_switcher"),
          run: () => setPicker("collections"),
        },
        {
          label: "Change theme",
          shortcut: keyFor("theme_picker"),
          run: () => setPicker("themes"),
        },
        {
          label: layoutLabel,
          shortcut: keyFor("layout_toggle"),
          run: switchLayout,
        },
        {
          label: sidebarHidden ? "Show the sidebar" : "Hide the sidebar",
          shortcut: keyFor("sidebar_toggle"),
          run: toggleSidebar,
        },
        ...(full || canExpand
          ? [
              {
                label: full ? "Show both panes" : `Expand the ${activePane}`,
                shortcut: keyFor("pane_expand"),
                run: toggleFull,
              },
            ]
          : []),
        {
          label: "Keyboard shortcuts",
          shortcut: keyFor("help_toggle"),
          run: () => setDialog("shortcuts"),
        },
      ],
    }),
    requests: () => ({
      placeholder: "Find request",
      items: allRequests(collection?.tree ?? []).map((request) => ({
        label: request.name,
        detail: parentPath(request.id) || "(root)",
        keywords: `${request.id} ${request.url}`,
        method: request.method,
        active: request.id === selectedId,
        run: () => leave(() => select(request.id)),
      })),
    }),
    collections: () => ({
      placeholder: "Switch collection",
      stacked: true,
      items: collections.map(({ path, name }) => ({
        label: name,
        detail: path,
        active: path === dir,
        run: () => switchCollection({ path, name }),
      })),
    }),
    environments: () => ({
      placeholder: "Switch environment",
      hint: "Also changes the terminal app",
      items: [
        ...(collection?.environments ?? []).map(({ name }) => ({
          label: name,
          dot: environmentColor(name),
          active: name === environment,
          run: () => switchEnvironment(name),
        })),
        {
          label: "No environment",
          dot: environmentColor(),
          active: !environment,
          run: () => switchEnvironment(undefined),
        },
        editorItem,
      ],
    }),
    themes: () => ({
      placeholder: "Change theme",
      hint: "Also changes the terminal app",
      items: themeChoices.map(({ name, detail, swatches }) => ({
        label: name,
        detail,
        swatches,
        active: name === theme,
        run: () => configure({ theme: name }),
      })),
      onHighlight: ({ label }) => applyTheme(label),
    }),
  }

  return (
    <div
      className={`app ${isMac ? "mac" : ""} ${sidebarHidden ? "no-sidebar" : ""} ${jumping ? "jumping" : ""}`}
      style={{ "--sidebar": `${sidebar}px` } as React.CSSProperties}
      data-active={activePane}
      onPointerDown={activate}
      onFocus={activate}
    >
      <header className="titlebar" data-tauri-drag-region>
        <button
          className="icon-button"
          aria-label="Sidebar"
          aria-pressed={!sidebarHidden}
          title={withKey(
            sidebarHidden ? "Show the sidebar" : "Hide the sidebar",
            "sidebar_toggle",
          )}
          onClick={toggleSidebar}
        >
          <PanelLeft />
        </button>
        <strong>Noodle</strong>
        <span className="version">v{settings.version}</span>
        <span className="slash">/</span>
        <button
          aria-haspopup="dialog"
          title={withKey("Switch collection", "collection_switcher")}
          onClick={() => setPicker("collections")}
        >
          <span className="name">{collectionName}</span>
          <ChevronDown size={14} />
        </button>
        <span className="space" data-tauri-drag-region />
        {/* The one of an environment is always in the footer. */}
        {dirty && !inEditor && (
          <button onClick={() => void saveOpen()}>
            <span className="label">
              Save <kbd>{keyFor("request_save")}</kbd>
            </span>
          </button>
        )}
        <button
          aria-haspopup="dialog"
          aria-label={`Environment: ${environment ?? "none"}`}
          title={withKey("Switch environment", "env_picker")}
          disabled={!collection}
          onClick={() => setPicker("environments")}
        >
          <span
            className="dot"
            style={{ background: environmentColor(environment) }}
          />
          <span className="name">{environment ?? "No environment"}</span>
        </button>
      </header>

      <aside data-pane="sidebar" data-jump="s" tabIndex={-1}>
        <nav
          aria-label={inEditor ? "Environments" : "Requests"}
          data-wraps={inEditor || undefined}
          onClick={({ target }) =>
            // Safari's engine does not do this, and the arrows start here.
            (target as Element).closest<HTMLElement>(".row")?.focus()
          }
        >
          {loadError && (
            <p className="error" role="alert">
              {loadError}
            </p>
          )}
          {!dir && (
            <p className="hint">
              No collections yet. Run <code>noodle collection create</code>,
              then come back to this window.
            </p>
          )}
          {dir && !collection && !loadError && (
            <p className="hint">Loading requests…</p>
          )}
          {inEditor ? (
            <EnvironmentList
              environments={environments}
              list={[
                ...(collection?.environments ?? []),
                ...environments.missing,
              ]}
              onSelect={(name, menuAt) =>
                leave(() => {
                  environments.select(name)
                  if (menuAt) setMenuAt(menuAt)
                })
              }
              onMenu={setMenuAt}
              onNew={() => ask("new-environment")}
            />
          ) : (
            <>
              {collection && !collection.tree.length && (
                <p className="hint">No requests here yet.</p>
              )}
              {renderTree(collection?.tree ?? [])}
            </>
          )}
        </nav>
      </aside>
      <Divider
        label="Resize the sidebar"
        vertical
        value={sidebar}
        min={200}
        max={480}
        step={20}
        onChange={setSidebar}
        onReset={() => setSidebar(defaultSidebar())}
        valueAt={({ clientX }) => clientX - 4}
      />

      <main
        aria-label={current?.request.name ?? environments.current?.file.name}
      >
        {inEditor ? (
          <EnvironmentEditor environments={environments} />
        ) : current ? (
          <>
            <UrlField
              key={key}
              request={current.draft}
              edit={edit}
              variables={variables}
            >
              <button
                className="icon-button"
                aria-label="Generate code"
                title="Generate code"
                onClick={() => setDialog("code")}
              >
                <CodeXml />
              </button>
              {busy ? (
                <button className="send" onClick={cancel}>
                  Cancel
                </button>
              ) : (
                <button
                  className="send primary"
                  title={withKey("Send", "request_send")}
                  onClick={() => void send()}
                >
                  Send
                </button>
              )}
            </UrlField>
            <Split layout={layout} full={full}>
              <RequestPane
                key={`request ${key}`}
                request={current.draft}
                saved={current.request}
                edit={edit}
                dir={dir}
                environment={environment}
                variables={variables}
                tab={requestTab}
                onTab={(tab) =>
                  openTab(selectedId!, { requestTab: REQUEST_TAB_KINDS[tab] })
                }
                collectionTlsVerify={collection?.tlsVerify ?? true}
              />
              <ResponsePane
                key={`response ${key}`}
                dir={dir}
                id={selectedId!}
                result={current.result}
                failure={current.failure}
                sending={current.sending}
                tab={responseTab}
                onTab={(tab) =>
                  openTab(selectedId!, {
                    responseTab: tab.toLowerCase() as TabPrefs["responseTab"],
                  })
                }
                onSend={() => void send()}
                onEnvironment={() => setPicker("environments")}
              />
            </Split>
          </>
        ) : openError ? (
          <p className="error" role="alert">
            {openError}
          </p>
        ) : (
          <p className="empty">
            {selectedId ? "Loading…" : "Select a request, or create one."}
          </p>
        )}
        {shownNotice && (
          <div
            className={shownNotice.error ? "notice error" : "notice"}
            role={shownNotice.error ? "alert" : "status"}
          >
            {shownNotice.text}
            <button
              className="icon-button"
              aria-label="Dismiss"
              onClick={() =>
                notice ? setNotice(undefined) : setDismissed(keybindError)
              }
            >
              <X size={14} />
            </button>
          </div>
        )}
      </main>

      <footer
        className="statusbar"
        aria-label="Shortcuts"
        // The selected row keeps the focus, because the shortcuts work on it.
        onMouseDown={(event) => event.preventDefault()}
      >
        <div>{footer.left.map(footerHint)}</div>
        <div>{footer.right.map(footerHint)}</div>
      </footer>

      {picker && (
        <Palette
          key={picker}
          {...pickers[picker]()}
          onClose={() => setPicker(null)}
        />
      )}

      {menuAt && (
        <Menu
          {...menuAt}
          label={inEditor ? "Environment actions" : "Request actions"}
          items={openActions.map(({ label, icon, dialog, off, action }) => ({
            label,
            icon,
            off,
            shortcut: action && keyFor(action),
            run: () => ask(dialog),
          }))}
          onClose={() => setMenuAt(null)}
        />
      )}
      {dialog === "shortcuts" && <Shortcuts keys={keys} onClose={close} />}
      {inEditor &&
        (dialog === "new-environment" ||
          dialog === "duplicate" ||
          dialog === "delete" ||
          dialog === "discard" ||
          dialog === "conflict" ||
          dialog === "leave") && (
          <EnvironmentDialogs
            // One can follow another.
            key={dialog}
            environments={environments}
            dialog={dialog}
            onLeave={() => leaving.current()}
            onClose={close}
          />
        )}
      {dialog === "new-request" && (
        <Dialog
          title="New request"
          confirm="Create"
          onClose={close}
          onConfirm={(values) => create(values)}
        >
          {requestFields()}
        </Dialog>
      )}
      {dialog === "new-folder" && (
        <Dialog
          title="New folder"
          confirm="Create"
          onClose={close}
          onConfirm={async ({ name, parent }) => {
            const { path } = await call("createFolder", {
              dir,
              parent: parent!,
              name: name!,
            })
            await reload()
            setExpanded((all) => new Set([...all, ...ancestors(path), path]))
          }}
        >
          {nameField()}
          {folderField("parent")}
        </Dialog>
      )}
      {current && dialog === "edit" && (
        <Dialog
          title="Edit request"
          confirm="Save"
          onClose={close}
          onConfirm={editRequest}
        >
          {requestFields(editing.current!.draft)}
        </Dialog>
      )}
      {current && dialog === "code" && (
        <CodeGenerator
          dir={dir}
          request={current.draft}
          environment={environment}
          onClose={close}
        />
      )}
      {current && dialog === "duplicate" && (
        <Dialog
          title="Duplicate request"
          confirm="Duplicate"
          onClose={close}
          onConfirm={(values) => create(values, current.draft)}
        >
          {nameField(`${current.request.name} copy`)}
        </Dialog>
      )}
      {current && dialog === "delete" && (
        <Dialog
          title={`Delete ${current.request.name}?`}
          confirm="Delete"
          danger
          onClose={close}
          onConfirm={remove}
        >
          <p>
            This deletes <code>{selectedId}.yml</code> from the collection.
          </p>
        </Dialog>
      )}
      {current && dialog === "discard" && (
        <Dialog
          title="Discard unsaved changes?"
          confirm="Discard"
          danger
          onClose={close}
          onConfirm={async () => {
            update(key, ({ request }) => ({ draft: request }))
            await read(selectedId!)
          }}
        >
          <p>{current.request.name} goes back to its saved version.</p>
        </Dialog>
      )}
      {current && dialog === "conflict" && (
        <Dialog
          title="This request changed on disk"
          confirm="Keep my version"
          danger
          onClose={close}
          onConfirm={() => save(true)}
          extra={{
            label: "Load the file",
            // It may still be running, so only the changes go.
            run: () => {
              update(key, ({ request }) => ({ draft: request }))
              read(selectedId!).catch((error) =>
                setNotice({ text: message(error), error: true }),
              )
            },
          }}
        >
          <p>
            Another app changed or deleted it after you opened it. Keeping your
            version replaces the file. Loading the file discards your changes.
          </p>
        </Dialog>
      )}
      {dialog === "discard-all" && (
        <Dialog
          title="Discard all unsaved changes?"
          confirm="Discard"
          danger
          onClose={close}
          onConfirm={discardRequests}
        >
          <p>These requests go back to their saved version:</p>
          <ul>
            {unsaved.map(([target, open]) => (
              <li key={target}>{open.request.name}</li>
            ))}
          </ul>
        </Dialog>
      )}
      {dialog === "quit" && (
        <Dialog
          title="Quit without saving?"
          confirm="Quit"
          danger
          onClose={close}
          onConfirm={quit}
        >
          <p>These have unsaved changes:</p>
          {unsavedNames}
        </Dialog>
      )}
      {dialog === "switch" && (
        <Dialog
          title={`Switch to ${nextCollection.name}?`}
          confirm="Discard"
          danger
          onClose={close}
          onConfirm={() => {
            discardRequests()
            environments.revert()
            setDir(nextCollection.path)
          }}
        >
          <p>This discards the unsaved changes of:</p>
          {unsavedNames}
        </Dialog>
      )}
    </div>
  )
}

function Divider({
  label,
  vertical,
  value,
  min,
  max,
  step,
  onChange,
  onReset,
  valueAt,
}: {
  label: string
  vertical: boolean
  value: number
  min: number
  max: number
  step: number
  onChange: (value: number) => void
  onReset: () => void
  valueAt: (event: React.PointerEvent) => number
}) {
  const move = (next: number) => onChange(Math.min(max, Math.max(min, next)))
  return (
    <div
      className={vertical ? "divider vertical" : "divider"}
      role="separator"
      aria-label={label}
      aria-orientation={vertical ? "vertical" : "horizontal"}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onDoubleClick={onReset}
      onKeyDown={({ key }) => {
        if (key === "ArrowUp" || key === "ArrowLeft") move(value - step)
        if (key === "ArrowDown" || key === "ArrowRight") move(value + step)
      }}
      onPointerDown={(event) =>
        event.currentTarget.setPointerCapture(event.pointerId)
      }
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          move(valueAt(event))
      }}
    />
  )
}

function Split({
  layout,
  full,
  children: [first, second],
}: {
  layout: "stacked" | "side-by-side"
  full: Pane | null
  children: [React.ReactNode, React.ReactNode]
}) {
  const [share, setShare] = useState(50)
  const box = useRef<HTMLDivElement>(null)
  return (
    <div
      className={`split ${layout} ${full ? `only-${full}` : ""}`}
      ref={box}
      style={{ "--share": `${share}%` } as React.CSSProperties}
    >
      {first}
      <Divider
        label="Resize request and response"
        vertical={layout === "side-by-side"}
        value={share}
        min={20}
        max={80}
        step={5}
        onChange={setShare}
        onReset={() => setShare(50)}
        valueAt={({ clientX, clientY }) => {
          const area = box.current!.getBoundingClientRect()
          return layout === "stacked"
            ? ((clientY - area.top) / area.height) * 100
            : ((clientX - area.left) / area.width) * 100
        }}
      />
      {second}
    </div>
  )
}
