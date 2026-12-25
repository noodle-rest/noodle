import { useEffect, useRef, useState } from "react"
import type { Method, Request } from "../../src/schema"
import { Dialog } from "./Dialog"
import { Icon } from "./Icon"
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
  type TreeItem,
} from "./noodle"
import { Palette, shortMethod, type PaletteItem } from "./Palette"
import { isMac, shortcut } from "./platform"
import {
  METHODS,
  RequestPane,
  UrlField,
  urlPatch,
  type RequestTab,
} from "./RequestPane"
import { ResponsePane, type ResponseTab, type Sending } from "./ResponsePane"
import { applyTheme, themeChoices } from "./theme"
import {
  allRequests,
  ancestors,
  filterTree,
  folderPaths,
  parentPath,
} from "./tree"

interface Open extends OpenRequest {
  draft: Request
  result?: SendResult
  failure?: string
  sending?: Sending
}

type DialogKind =
  | "new-request"
  | "new-folder"
  | "rename"
  | "duplicate"
  | "delete"
  | "discard"
  | "conflict"
  | "quit"

type Picker = "commands" | "collections" | "environments" | "themes"

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

const isDirty = ({ request, draft }: Open) =>
  request !== draft && JSON.stringify(request) !== JSON.stringify(draft)

const EMPTY_REQUEST = { url: "", params: [] } as unknown as Request

export function App({ initial }: { initial: Settings }) {
  const [settings, setSettings] = useState(initial)
  const { theme, layout, collections } = settings
  const [dir, setDir] = useState(collections[0]?.path ?? "")
  const [collection, setCollection] = useState<Collection | null>(null)
  const [loadError, setLoadError] = useState("")
  const [query, setQuery] = useState("")
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Requests opened in this session, with their unsaved changes and responses.
  const [opened, setOpened] = useState<Record<string, Open>>({})
  const [openError, setOpenError] = useState("")
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()
  const [dialog, setDialog] = useState<DialogKind | null>(null)
  const [picker, setPicker] = useState<Picker | null>(null)
  const [requestTab, setRequestTab] = useState<RequestTab>("Headers")
  const [responseTab, setResponseTab] = useState<ResponseTab>("Body")
  const search = useRef<HTMLInputElement>(null)

  const keyOf = (id: string) => `${dir}\n${id}`
  const key = selectedId === null ? "" : keyOf(selectedId)
  const current: Open | undefined = opened[key]
  const environment = collection?.environment

  const update = (target: string, change: (open: Open) => Partial<Open>) =>
    setOpened((all) =>
      all[target]
        ? { ...all, [target]: { ...all[target], ...change(all[target]) } }
        : all,
    )
  const edit = (patch: Partial<Request>) =>
    update(key, ({ draft }) => ({ draft: { ...draft, ...patch } }))

  const latest = useRef({ dir, selectedId, opened })
  latest.current = { dir, selectedId, opened }

  // ── Settings shared with the TUI ────────────────────────────────────
  // Writes run in order, and a read that a write overtook is out of date.
  const writes = useRef({ count: 0, last: Promise.resolve() })
  const store = (write: () => Promise<unknown>, undo: () => void) => {
    writes.current.count++
    writes.current.last = writes.current.last.then(write).then(
      () => {},
      (error) => {
        undo()
        setNotice({ text: message(error), error: true })
      },
    )
  }
  const configure = (change: Partial<Pick<Settings, "theme" | "layout">>) => {
    setSettings((all) => ({ ...all, ...change }))
    store(
      () => call("configure", change),
      () => setSettings((all) => ({ ...all, theme, layout })),
    )
  }
  const switchLayout = () =>
    configure({ layout: layout === "stacked" ? "side-by-side" : "stacked" })
  const switchEnvironment = (name?: string) => {
    const show = (next?: string) =>
      latest.current.dir === dir &&
      setCollection((open) => open && { ...open, environment: next })
    show(name)
    store(
      () => call("setEnvironment", { dir, environment: name }),
      () => show(environment),
    )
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
    setQuery("")
    reload().then(
      (loaded) => {
        if (latest.current.dir !== dir) return
        setExpanded(new Set(loaded.expandedFolders))
        const last = loaded.lastRequest
        if (last && allRequests(loaded.tree).some(({ id }) => id === last))
          select(last)
      },
      (error) => latest.current.dir === dir && setLoadError(message(error)),
    )
  }, [dir])

  /** Reads a request; unsaved changes always win over the file. */
  async function read(id: string) {
    const target = keyOf(id)
    const file = await call("get", { dir, id })
    setOpened((all) => {
      const open = all[target]
      if (open && (isDirty(open) || open.version === file.version)) return all
      return { ...all, [target]: { ...open, ...file, draft: file.request } }
    })
  }

  function select(id: string) {
    setSelectedId(id)
    setOpenError("")
    setNotice(undefined)
    setExpanded((all) => new Set([...all, ...ancestors(id)]))
    void call("remember", { dir, lastRequest: id }).catch(() => {})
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
      const { tree } = await reload()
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
  async function save(overwrite = false) {
    if (!current || (!isDirty(current) && !overwrite)) return
    const { draft, version } = current
    try {
      const file = await call("save", {
        dir,
        request: draft,
        ...(!overwrite && { version }),
      })
      update(key, (open) => ({
        ...file,
        // Keep what was typed while saving.
        draft: open.draft === draft ? file.request : open.draft,
      }))
      setNotice({ text: `Saved ${draft.name}` })
      await reload()
    } catch (error) {
      if (error instanceof NoodleError && error.code === "conflict")
        setDialog("conflict")
      else setNotice({ text: message(error), error: true })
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

  async function rename(name: string) {
    const { id, warning } = {
      warning: undefined,
      ...(await call("rename", {
        dir,
        id: selectedId!,
        name,
        ...(isDirty(current!) && { version: current!.version }),
      })),
    }
    const file = await call("get", { dir, id })
    setOpened(({ [key]: open, ...rest }) => ({
      ...rest,
      [keyOf(id)]: {
        ...open,
        ...file,
        draft: isDirty(open!)
          ? { ...open!.draft, id, name: file.request.name }
          : file.request,
      },
    }))
    await reload()
    setSelectedId(id)
    void call("remember", { dir, lastRequest: id }).catch(() => {})
    setNotice({ text: warning ?? `Renamed to ${file.request.name}` })
  }

  async function remove() {
    await call("remove", { dir, id: selectedId! })
    setSelectedId(null)
    forget(selectedId!)
    await reload()
  }

  // ── Unsaved changes and shortcuts ───────────────────────────────────
  const unsaved = Object.entries(opened).filter(([, open]) => isDirty(open))
  const hasUnsaved = unsaved.length > 0
  useEffect(() => setUnsaved(hasUnsaved), [hasUnsaved])
  useEffect(() => onQuitRequest(() => setDialog("quit")), [])

  const keyDown = (event: KeyboardEvent) => {
    if ((!event.metaKey && !event.ctrlKey) || event.altKey) return
    if (dialog || picker) return
    const target = event.target as Element
    // On a Mac, Control with a letter moves the cursor in text fields.
    if (
      isMac &&
      !event.metaKey &&
      event.key.length === 1 &&
      event.key !== "s" &&
      target.closest?.("input, textarea, .cm-editor")
    )
      return
    const run = {
      k: () => setPicker("commands"),
      p: () => setPicker("commands"),
      o: () => setPicker("collections"),
      e: () => collection && setPicker("environments"),
      t: () => setPicker("themes"),
      l: switchLayout,
      Enter: send,
      s: () => save(),
      n: () => collection && setDialog("new-request"),
      // Inside an editor, its own search handles the key.
      f: target.closest?.(".editor")
        ? undefined
        : () => search.current?.select(),
    }[event.key]
    if (!run) return
    event.preventDefault()
    void run()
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
    void call("remember", { dir, expandedFolders: [...next] }).catch(() => {})
  }

  // Errors stay until they are read.
  useEffect(() => {
    if (!notice || notice.error) return
    const timer = setTimeout(() => setNotice(undefined), 4000)
    return () => clearTimeout(timer)
  }, [notice])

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
        const open = query.trim() !== "" || expanded.has(item.path)
        return (
          <li key={item.path}>
            <button
              className="row folder"
              aria-expanded={open}
              onClick={() => toggle(item.path)}
            >
              <Icon name="down" size={14} />
              <span className="name">{item.name}</span>
            </button>
            {open && renderTree(item.children, depth + 1)}
          </li>
        )
      })}
    </ul>
  )

  const visible = filterTree(collection?.tree ?? [], query)
  const nameField = (value = "") => (
    <label>
      <span>Name</span>
      <input name="name" defaultValue={value} required autoFocus />
    </label>
  )
  const folderField = (name: string) => (
    <label>
      <span>Folder</span>
      <select
        name={name}
        defaultValue={selectedId ? parentPath(selectedId) : ""}
      >
        <option value="">Collection root</option>
        {folderPaths(collection?.tree ?? []).map((path) => (
          <option key={path}>{path}</option>
        ))}
      </select>
    </label>
  )
  const close = () => setDialog(null)

  const layoutLabel =
    layout === "stacked" ? "Put the panes side by side" : "Stack the panes"
  const collectionName =
    collections.find(({ path }) => path === dir)?.name ??
    (dir || "No collection")
  const environmentColor = (name?: string) => {
    if (!name) return "var(--muted)"
    const color =
      collection?.environments.find((item) => item.name === name)?.color ?? ""
    // The color comes from a file, so only a theme color name may enter the style.
    return /^\w+$/.test(color) ? `var(--${color}, var(--info))` : "var(--info)"
  }
  const dirty = !!current && isDirty(current)
  const busy = !!current?.sending
  const requestActions: { label: string; dialog: DialogKind; off?: boolean }[] =
    [
      { label: "Rename", dialog: "rename", off: busy },
      { label: "Duplicate", dialog: "duplicate" },
      { label: "Discard changes", dialog: "discard", off: !dirty },
      { label: "Delete", dialog: "delete", off: busy },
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
      placeholder: "Search requests and commands",
      items: [
        ...(current
          ? [
              busy
                ? { group: "Request", label: "Cancel request", run: cancel }
                : {
                    group: "Request",
                    label: "Send request",
                    shortcut: shortcut("↵"),
                    run: () => void send(),
                  },
              ...(dirty
                ? [
                    {
                      label: "Save request",
                      shortcut: shortcut("S"),
                      run: () => void save(),
                    },
                  ]
                : []),
              ...requestActions
                .filter(({ off }) => !off)
                .map(({ label, dialog }) => ({
                  label: `${label}…`,
                  run: () => setDialog(dialog),
                })),
            ]
          : []),
        ...(collection
          ? [
              {
                group: "Create",
                label: "New request…",
                shortcut: shortcut("N"),
                run: () => setDialog("new-request"),
              },
              { label: "New folder…", run: () => setDialog("new-folder") },
              {
                group: "Switch",
                label: "Switch environment…",
                shortcut: shortcut("E"),
                run: () => setPicker("environments"),
              },
            ]
          : []),
        {
          ...(!collection && { group: "Switch" }),
          label: "Switch collection…",
          shortcut: shortcut("O"),
          run: () => setPicker("collections"),
        },
        {
          label: "Change theme…",
          shortcut: shortcut("T"),
          run: () => setPicker("themes"),
        },
        {
          label: layoutLabel,
          shortcut: shortcut("L"),
          run: switchLayout,
        },
        ...allRequests(collection?.tree ?? []).map((request, index) => ({
          ...(index === 0 && { group: "Go to request" }),
          label: request.name,
          detail: request.url,
          method: request.method,
          run: () => select(request.id),
        })),
      ],
    }),
    collections: () => ({
      placeholder: "Switch collection",
      items: collections.map(({ path, name }) => ({
        label: name,
        detail: path,
        active: path === dir,
        run: () => setDir(path),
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
    <div className={isMac ? "app mac" : "app"}>
      <header className="titlebar" data-tauri-drag-region>
        <strong>Noodle</strong>
        <span className="version">v{settings.version}</span>
        <span className="slash">/</span>
        <button
          aria-haspopup="dialog"
          title={`Switch collection  ${shortcut("O")}`}
          onClick={() => setPicker("collections")}
        >
          <span className="name">{collectionName}</span>
          <Icon name="down" size={14} />
        </button>
        <span className="space" data-tauri-drag-region />
        <button
          className="icon-button"
          aria-label="Commands"
          title={`Commands  ${shortcut("K")}`}
          onClick={() => setPicker("commands")}
        >
          <Icon name="search" />
        </button>
        <button
          aria-haspopup="dialog"
          aria-label={`Environment: ${environment ?? "none"}`}
          title={`Switch environment  ${shortcut("E")}`}
          disabled={!collection}
          onClick={() => setPicker("environments")}
        >
          <span
            className="dot"
            style={{ background: environmentColor(environment) }}
          />
          <span className="name">{environment ?? "No environment"}</span>
          <Icon name="down" size={14} />
        </button>
      </header>

      <aside>
        <div className="filter">
          <label>
            <Icon name="filter" size={14} />
            <input
              ref={search}
              aria-label="Filter requests"
              placeholder="Filter"
              title={shortcut("F")}
              spellCheck={false}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => event.key === "Escape" && setQuery("")}
            />
          </label>
          <button
            className="icon-button"
            aria-label="New folder"
            title="New folder"
            disabled={!collection}
            onClick={() => setDialog("new-folder")}
          >
            <Icon name="folder" />
          </button>
          <button
            className="icon-button"
            aria-label="New request"
            title={`New request  ${shortcut("N")}`}
            disabled={!collection}
            onClick={() => setDialog("new-request")}
          >
            <Icon name="plus" />
          </button>
        </div>
        <nav aria-label="Requests">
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
          {collection && !visible.length && (
            <p className="hint">
              {query.trim() ? "No matching requests." : "No requests here yet."}
            </p>
          )}
          {renderTree(visible)}
        </nav>
      </aside>

      <main>
        {current ? (
          <>
            <header>
              {parentPath(selectedId!) && (
                <span className="parent">
                  {parentPath(selectedId!)} <span className="slash">/</span>
                </span>
              )}
              <h1>{current.request.name}</h1>
              {dirty && (
                <button onClick={() => void save()}>
                  Save <kbd>{shortcut("S")}</kbd>
                </button>
              )}
              <button
                className="icon-button"
                aria-label={layoutLabel}
                title={`${layoutLabel}  ${shortcut("L")}`}
                onClick={switchLayout}
              >
                <Icon name={layout === "stacked" ? "columns" : "rows"} />
              </button>
              <button
                className="icon-button"
                aria-label="Request actions"
                title="Request actions"
                popoverTarget="request-menu"
              >
                <Icon name="more" />
              </button>
              <div id="request-menu" className="menu" popover="auto">
                {requestActions.map(({ label, dialog, off }) => (
                  <button
                    key={label}
                    disabled={off}
                    popoverTarget="request-menu"
                    popoverTargetAction="hide"
                    onClick={() => setDialog(dialog)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </header>
            <UrlField key={key} request={current.draft} edit={edit}>
              {busy ? (
                <button className="send" onClick={cancel}>
                  Cancel
                </button>
              ) : (
                <button
                  className="send primary"
                  title={`Send  ${shortcut("↵")}`}
                  onClick={() => void send()}
                >
                  Send
                </button>
              )}
            </UrlField>
            <Split layout={layout}>
              <RequestPane
                key={`request ${key}`}
                request={current.draft}
                saved={current.request}
                edit={edit}
                tab={requestTab}
                onTab={setRequestTab}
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
                onTab={setResponseTab}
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
        {notice && (
          <div
            className={notice.error ? "notice error" : "notice"}
            role={notice.error ? "alert" : "status"}
          >
            {notice.text}
            <button
              className="icon-button"
              aria-label="Dismiss"
              onClick={() => setNotice(undefined)}
            >
              <Icon name="close" size={14} />
            </button>
          </div>
        )}
      </main>

      {picker && (
        <Palette
          key={picker}
          {...pickers[picker]()}
          onClose={() => setPicker(null)}
        />
      )}

      {dialog === "new-request" && (
        <Dialog
          title="New request"
          confirm="Create"
          onClose={close}
          onConfirm={(values) => create(values)}
        >
          {nameField()}
          <label>
            <span>Method</span>
            <select name="method">
              {METHODS.map((method) => (
                <option key={method}>{method}</option>
              ))}
            </select>
          </label>
          <label>
            <span>URL</span>
            <input
              name="url"
              className="mono"
              placeholder="https://api.example.com/users"
              spellCheck={false}
            />
          </label>
          {folderField("folder")}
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
      {current && dialog === "rename" && (
        <Dialog
          title="Rename request"
          confirm="Rename"
          onClose={close}
          onConfirm={({ name }) => rename(name!)}
        >
          {nameField(current.request.name)}
        </Dialog>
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
            run: () => {
              forget(selectedId!)
              select(selectedId!)
            },
          }}
        >
          <p>
            Another app changed or deleted it after you opened it. Keeping your
            version replaces the file. Loading the file discards your changes.
          </p>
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
          <p>These requests have unsaved changes:</p>
          <ul>
            {unsaved.map(([target, open]) => (
              <li key={target}>{open.request.name}</li>
            ))}
          </ul>
        </Dialog>
      )}
    </div>
  )
}

function Split({
  layout,
  children: [first, second],
}: {
  layout: "stacked" | "side-by-side"
  children: [React.ReactNode, React.ReactNode]
}) {
  const [share, setShare] = useState(50)
  const box = useRef<HTMLDivElement>(null)
  const move = (next: number) => setShare(Math.min(80, Math.max(20, next)))
  return (
    <div
      className={`split ${layout}`}
      ref={box}
      style={{ "--share": `${share}%` } as React.CSSProperties}
    >
      {first}
      <div
        className="divider"
        role="separator"
        aria-label="Resize request and response"
        aria-orientation={layout === "stacked" ? "horizontal" : "vertical"}
        aria-valuenow={Math.round(share)}
        tabIndex={0}
        onDoubleClick={() => setShare(50)}
        onKeyDown={({ key }) => {
          if (key === "ArrowUp" || key === "ArrowLeft") move(share - 5)
          if (key === "ArrowDown" || key === "ArrowRight") move(share + 5)
        }}
        onPointerDown={(event) =>
          event.currentTarget.setPointerCapture(event.pointerId)
        }
        onPointerMove={(event) => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
          const area = box.current!.getBoundingClientRect()
          move(
            layout === "stacked"
              ? ((event.clientY - area.top) / area.height) * 100
              : ((event.clientX - area.left) / area.width) * 100,
          )
        }}
      />
      {second}
    </div>
  )
}
