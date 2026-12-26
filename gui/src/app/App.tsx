import {
  ChevronDown,
  CodeXml,
  Copy,
  PanelLeft,
  Pencil,
  Trash2,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import type { Request } from "../../../src/schema"
import { syncPathParamsWithUrl } from "../../../src/ui/urlParams"
import { onQuitRequest, type Settings, type TabPrefs } from "../backend/noodle"
import { Menu } from "../components/Menu"
import { Palette, type PaletteItem } from "../components/Palette"
import { searchEditor } from "../editor/CodeEditor"
import { colorOf } from "../environments/colors"
import {
  EnvironmentDialogs,
  saveOrAsk,
} from "../environments/EnvironmentDialogs"
import { EnvironmentEditor } from "../environments/EnvironmentEditor"
import { EnvironmentList } from "../environments/EnvironmentList"
import { footerHints, type FocusKind, type Hint } from "../keyboard/footer"
import {
  actionNames,
  appKeys,
  keyLabel,
  pressedKey,
  type ActionName,
} from "../keyboard/keys"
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
} from "../keyboard/navigation"
import { isMac } from "../platform"
import { CodeGenerator } from "../requests/CodeGenerator"
import { RequestDialogs } from "../requests/RequestDialogs"
import {
  REQUEST_TAB_KINDS,
  REQUEST_TABS,
  RequestPane,
} from "../requests/RequestPane"
import { RequestTree } from "../requests/RequestTree"
import { allRequests, folderPaths, parentPath } from "../requests/tree"
import { UrlField } from "../requests/UrlField"
import { RESPONSE_TABS, ResponsePane } from "../response/ResponsePane"
import { applyTheme, themeChoices } from "../theme"
import { Shortcuts } from "./Shortcuts"
import { Divider, Split } from "./Split"
import { UnsavedDialogs } from "./UnsavedDialogs"
import { isDirty, message, useWorkspace } from "./useWorkspace"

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

/** A share of the window, within reason. */
const defaultSidebar = () => Math.min(320, Math.max(220, innerWidth * 0.23))

export function App({ initial }: { initial: Settings }) {
  const [dialog, setDialog] = useState<DialogKind | null>(null)
  const {
    settings,
    configure,
    dir,
    setDir,
    collection,
    loadError,
    switchEnvironment,
    environment,
    environments,
    inEditor,
    expanded,
    toggleFolder,
    createFolder,
    selectedId,
    select,
    key,
    keyOf,
    opened,
    openError,
    current,
    variables,
    openTabs,
    openTab,
    edit,
    save,
    send,
    cancel,
    create,
    editRequest,
    discard,
    remove,
    unsaved,
    hasUnsaved,
    discardRequests,
    notice,
    setNotice,
  } = useWorkspace(initial, () => setDialog("conflict"))
  const { theme, layout, collections, keybinds, keybindError } = settings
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

  /** The request as it was when its Edit dialog opened, for the version. */
  const editing = useRef(current)
  if (dialog !== "edit") editing.current = current

  const switchLayout = () =>
    configure({ layout: layout === "stacked" ? "side-by-side" : "stacked" })
  // The theme picker previews themes; closing it brings the saved one back.
  useEffect(() => {
    if (picker !== "themes") applyTheme(theme)
  }, [theme, picker])

  // ── Unsaved changes and shortcuts ───────────────────────────────────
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
              <RequestTree
                items={collection?.tree ?? []}
                selectedId={selectedId}
                expanded={expanded}
                unsavedOf={(id) => {
                  const open = opened[keyOf(id)]
                  return (
                    open && { method: open.draft.method, dirty: isDirty(open) }
                  )
                }}
                onSelect={select}
                onToggle={toggleFolder}
                onMenu={setMenuAt}
              />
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
      {(dialog === "new-request" ||
        dialog === "new-folder" ||
        dialog === "edit" ||
        dialog === "duplicate" ||
        dialog === "delete" ||
        dialog === "discard" ||
        dialog === "conflict") && (
        <RequestDialogs
          // One can follow another; an environment has some of the same ones.
          key={`request ${dialog}`}
          dialog={dialog}
          open={dialog === "edit" ? current && editing.current : current}
          folders={folderPaths(collection?.tree ?? [])}
          folder={selectedId ? parentPath(selectedId) : ""}
          variables={variables}
          onCreate={create}
          onCreateFolder={createFolder}
          onEdit={editRequest}
          onRemove={remove}
          onDiscard={discard}
          onOverwrite={() => save(true)}
          onError={(error) => setNotice({ text: message(error), error: true })}
          onClose={close}
        />
      )}
      {current && dialog === "code" && (
        <CodeGenerator
          dir={dir}
          request={current.draft}
          environment={environment}
          onClose={close}
        />
      )}
      {(dialog === "discard-all" ||
        dialog === "quit" ||
        dialog === "switch") && (
        <UnsavedDialogs
          key={dialog}
          dialog={dialog}
          requests={unsaved.map(([target, { request }]) => ({
            key: target,
            name: request.name,
          }))}
          environments={environments.unsaved}
          nextCollection={nextCollection.name}
          onDiscardRequests={discardRequests}
          onSwitch={() => {
            discardRequests()
            environments.revert()
            setDir(nextCollection.path)
          }}
          onClose={close}
        />
      )}
    </div>
  )
}
