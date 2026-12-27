import { useEffect, useRef, useState } from "react"
import type { Method, Request } from "../../../src/schema"
import {
  call,
  NoodleError,
  sendRequest,
  setUnsaved,
  type Collection,
  type OpenRequest,
  type SendResult,
  type Settings,
  type TabPrefs,
} from "../backend/noodle"
import { useEnvironments } from "../environments/useEnvironments"
import { noteSaving } from "../keyboard/navigation"
import { allRequests, ancestors, parentPath } from "../requests/tree"
import { urlPatch } from "../requests/UrlField"
import { receive, type Sending } from "../response/sending"

export interface Open extends OpenRequest {
  draft: Request
  result?: SendResult
  failure?: string
  /** The environment of the last send, for what it could not find there. */
  sentIn?: string
  sending?: Sending
}

const NO_VARIABLES: string[] = []
const DEFAULT_TABS: TabPrefs = { requestTab: "headers", responseTab: "body" }

export const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

export const isDirty = ({ request, draft }: Open) =>
  request !== draft && JSON.stringify(request) !== JSON.stringify(draft)

const EMPTY_REQUEST = { url: "", params: [] } as unknown as Request

/** The open collection: its settings, requests, and environments, and what is not saved yet. */
export function useWorkspace(
  initial: Settings,
  /** The file of the open request changed since it was read. */
  onConflict: () => void,
) {
  const [settings, setSettings] = useState(initial)
  const [dir, setDir] = useState(settings.collections[0]?.path ?? "")
  const [collection, setCollection] = useState<Collection | null>(null)
  const [loadError, setLoadError] = useState("")
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Requests opened in this session, with their unsaved changes and responses.
  const [opened, setOpened] = useState<Record<string, Open>>({})
  const [openError, setOpenError] = useState("")
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>()
  const [tabs, setTabs] = useState<Record<string, TabPrefs>>({})
  const openTabs = tabs[selectedId ?? ""] ?? DEFAULT_TABS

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
  const switchEnvironment = (name?: string) => {
    setCollection((open) => open && { ...open, environment: name })
    store(() => call("setEnvironment", { dir, environment: name }))
  }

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
    const showSaved = noteSaving()
    try {
      const file = await call("save", {
        dir,
        request: draft,
        ...(!overwrite && { version }),
      })
      saves.current++
      showSaved(() =>
        update(key, (open) => ({
          ...file,
          // Keep what was typed while saving.
          draft: open.draft === draft ? file.request : open.draft,
        })),
      )
      setNotice({ text: `Saved ${draft.name}` })
      await reload()
    } catch (error) {
      const conflict = error instanceof NoodleError && error.code === "conflict"
      // The dialog is about the open request.
      if (conflict && latest.current.key === key) onConflict()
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
    const start = Date.now()
    const { id, result } = sendRequest(
      {
        dir,
        request: current.draft,
        ...(environment && { environment }),
      },
      (progress) =>
        update(key, ({ sending = { id, start } }) => ({
          sending: receive(sending, progress),
        })),
    )
    setNotice(undefined)
    update(key, () => ({
      sending: { id, start },
      sentIn: environment,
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

  /** Renames or moves the request too; `before` is how it was when the form opened. Returns its key. */
  async function editRequest(values: Record<string, string>, before: Open) {
    const { request, draft, version } = before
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
        draft: isDirty(before)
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
    return keyOf(id)
  }

  async function createFolder(name: string, parent: string) {
    const { path } = await call("createFolder", { dir, parent, name })
    await reload()
    setExpanded((all) => new Set([...all, ...ancestors(path), path]))
  }

  /** The open request goes back to its file. */
  const discard = () => {
    update(key, ({ request }) => ({ draft: request }))
    return read(selectedId!)
  }

  async function remove() {
    await call("remove", { dir, id: selectedId! })
    setSelectedId(null)
    forget(selectedId!)
    // A new request with its name starts on the first tabs.
    openTab(selectedId!, DEFAULT_TABS)
    await reload()
  }

  const toggleFolder = (path: string) => {
    const next = new Set(expanded)
    if (!next.delete(path)) next.add(path)
    setExpanded(next)
    remember({ expandedFolders: [...next] })
  }

  // ── Unsaved changes ─────────────────────────────────────────────────
  const unsaved = Object.entries(opened).filter(([, open]) => isDirty(open))
  const hasUnsaved = unsaved.length + environments.unsaved.length > 0
  useEffect(() => setUnsaved(hasUnsaved), [hasUnsaved])
  const discardRequests = () => {
    for (const [target] of unsaved)
      update(target, ({ request }) => ({ draft: request }))
  }

  // Errors stay until they are read.
  useEffect(() => {
    if (!notice || notice.error) return
    const timer = setTimeout(() => setNotice(undefined), 4000)
    return () => clearTimeout(timer)
  }, [notice])

  return {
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
  }
}
