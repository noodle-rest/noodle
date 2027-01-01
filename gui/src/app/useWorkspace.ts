import { useEffect, useRef, useState } from "react"
import { lang } from "../../../src/lang"
import type { Method, Request } from "../../../src/schema"
import type { FolderFieldKind } from "../../../src/ui/editMode"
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
  type TreeItem,
} from "../backend/noodle"
import { problemNotice, yamlDraft, type WithYaml } from "../editor/yamlDraft"
import { useEnvironments } from "../environments/useEnvironments"
import { useFolders } from "../folders/useFolders"
import { noteSaving } from "../keyboard/navigation"
import {
  folderFile,
  ownerOf,
  requestFile,
  SETTINGS_FILE,
} from "../repair/files"
import { useRepair } from "../repair/useRepair"
import {
  allRequests,
  ancestors,
  folderPaths,
  movedPlace,
  placeIn,
  parentPath,
  pickKeys,
  type Target,
} from "../requests/tree"
import { urlPatch } from "../requests/UrlField"
import { receive, type Sending } from "../response/sending"
import { useRunner } from "../runner/useRunner"
import { useSettings } from "../settings/useSettings"

export interface Open extends OpenRequest, WithYaml {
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

export const requestYaml = yamlDraft<Request, OpenRequest, Open>({
  kind: "request",
  saved: ({ request }) => request,
  parse: (text, { id }) => lang.parseRequest(id, text),
  serialize: lang.serializeRequest,
})
export const { isDirty } = requestYaml

const EMPTY_REQUEST = { url: "", params: [] } as unknown as Request

/** What the app says for a moment. */
export interface Notice {
  text: string
  error?: boolean
  /** Only the user closes it, as an error. */
  stays?: boolean
}

/** The open collection: its settings, requests, and environments, and what is not saved yet. */
export function useWorkspace(
  initial: Settings,
  /** The file of the open request or folder changed since it was read. */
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
  const [notice, setNotice] = useState<Notice>()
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
  const preferences = useSettings({
    dir,
    refresh: () => refreshRef.current(),
    say: (text, error) => setNotice({ text, error }),
  })
  /** The settings of the app are a window over everything. */
  const inSettings = preferences.page !== null
  const runner = useRunner({
    dir,
    collection,
    environment,
    onFinish: () => void refreshRef.current(),
  })
  /** The runner takes the place of the request too, and so do the settings of the collection. */
  const inRunner = runner.isOpen && !inEditor
  const inCollection = preferences.inCollection && !inEditor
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
    update(key, ({ draft }) => ({
      draft: { ...draft, ...patch },
      yaml: undefined,
    }))

  /** The request that was open last, or the folder, with a `/` at its end. */
  const lastOpen = useRef<string>(undefined)
  // In order, so that the last change wins.
  const remembered = useRef(Promise.resolve())
  const remember = (
    change: Omit<Parameters<typeof call<"remember">>[1], "dir">,
  ) => {
    if (change.lastRequest) lastOpen.current = change.lastRequest
    remembered.current = remembered.current
      .then(() => call("remember", { dir, ...change }))
      .catch(() => {})
  }
  const folders = useFolders({
    dir,
    covered: inEditor,
    reload: () => reload(),
    rememberTabs: (folderTabs) => remember({ folderTabs }),
    say: (text, error) => setNotice({ text, error }),
    onConflict,
  })
  /** The files that noodle cannot read, as of the last load. */
  const broken = useRef<string[]>([])
  /** The one that an old collection waits for; until then only files like it open. */
  const blocker = useRef<string>(undefined)
  /** Takes the place of the request or folder that it belongs to. */
  const repair = useRepair({
    dir,
    covered: inEditor,
    reload: () => reload(),
    onSettled: (file, tree) => openOwner(file, tree),
    say: (text, error) => setNotice({ text, error }),
    onConflict,
  })
  /** The open folder; it takes the place of the request. */
  const folder = folders.current
  const openTab = (id: string, change: Partial<TabPrefs>) => {
    const next = { ...DEFAULT_TABS, ...tabs[id], ...change }
    setTabs((all) => ({ ...all, [id]: next }))
    remember({ tabs: { [id]: next } })
  }

  // Without a key while something covers the request.
  const now = {
    dir,
    selectedId,
    opened,
    expanded,
    tabs,
    folders,
    key: current && key,
  }
  const latest = useRef(now)
  latest.current = now

  // ── Settings shared with the TUI ────────────────────────────────────
  // Writes run in order, and a read that a write overtook is out of date.
  const writes = useRef({ count: 0, last: Promise.resolve() })
  /** How many wait or run: closing the window now would lose them. */
  const [storing, setStoring] = useState(0)
  const store = (write: () => Promise<unknown>) => {
    writes.current.count++
    setStoring((count) => count + 1)
    writes.current.last = writes.current.last.then(write).then(
      () => {},
      (error) => {
        setNotice({ text: message(error), error: true })
        // Shows what is saved, once the later writes are done too.
        void refreshRef.current()
      },
    )
    void writes.current.last.then(() => setStoring((count) => count - 1))
  }
  const configure = (
    change: Partial<
      Pick<
        Settings,
        | "theme"
        | "theme_mode"
        | "layout"
        | "confirm_undo_all"
        | "format_on_save"
        | "gui_shortcuts"
        | "gui_font_size"
        | "gui_last_status"
        | "gui_git_changes"
        | "gui_wrap_lines"
      >
    >,
  ) => {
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
      broken.current = loaded.problems.map(({ file }) => file)
      blocker.current = loaded.blocker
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
    lastOpen.current = undefined
    broken.current = []
    blocker.current = undefined
    environments.close()
    folders.close()
    repair.close()
    preferences.closeCollection()
    runner.close()
    reload().then(
      (loaded) => {
        if (latest.current.dir !== dir) return
        setExpanded(new Set(loaded.expandedFolders))
        setTabs(loaded.tabs)
        folders.start(loaded.folderTabs)
        // Nothing can be sent before that one is fixed.
        if (broken.current.includes(SETTINGS_FILE)) selectFile(SETTINGS_FILE)
        else openLast(loaded.tree, loaded.lastRequest)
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
      return {
        ...all,
        [target]: { ...open, ...file, draft: file.request, yaml: undefined },
      }
    })
  }

  /** Its unsaved changes are still there, so it opens as it was. */
  const isChanged = (id: string) => {
    const open = latest.current.opened[keyOf(id)]
    return !!open && isDirty(open)
  }

  function selectBlocker() {
    selectFile(blocker.current!)
    setNotice({
      text: `Fix ${blocker.current} first. This collection is from an older noodle, and its upgrade needs all files.`,
      error: true,
    })
  }

  /** On its last tab, or on another one, over its YAML. */
  function select(id: string, tab?: TabPrefs["requestTab"]) {
    const file = requestFile(id)
    if (broken.current.includes(file) && !isChanged(id)) return selectFile(file)
    if (blocker.current) return selectBlocker()
    environments.close()
    preferences.closeCollection()
    runner.close()
    folders.close()
    repair.close()
    setSelectedId(id)
    if (tab) {
      openTab(id, { requestTab: tab })
      // YAML with a problem stays, because closing it would lose the text.
      update(keyOf(id), ({ yaml }) => (yaml?.problem ? {} : { inYaml: false }))
    }
    setOpenError("")
    setNotice(undefined)
    setExpanded((all) => new Set([...all, ...ancestors(id)]))
    remember({ lastRequest: id })
    read(id).catch(
      (error) =>
        latest.current.selectedId === id && setOpenError(message(error)),
    )
  }

  function selectFolder(path: string, tab?: FolderFieldKind) {
    const file = folderFile(path)
    if (broken.current.includes(file) && !folders.isDirty(path))
      return selectFile(file)
    if (blocker.current) return selectBlocker()
    preferences.closeCollection()
    runner.close()
    repair.close()
    setSelectedId(null)
    setNotice(undefined)
    setExpanded((all) => new Set([...all, ...ancestors(path)]))
    remember({ lastRequest: `${path}/` })
    return folders.select(path, tab)
  }

  /** Opens a file that noodle cannot read, as its text. */
  function selectFile(file: string) {
    environments.close()
    preferences.closeCollection()
    runner.close()
    folders.close()
    setSelectedId(null)
    setNotice(undefined)
    const { kind, id } = ownerOf(file)
    setExpanded((all) => new Set([...all, ...ancestors(id)]))
    if (kind !== "settings")
      remember({ lastRequest: kind === "folder" ? `${id}/` : id })
    repair.select(file)
  }

  /** Opens what a file belongs to, once noodle can read it, or the file is gone. */
  function openOwner(file: string, tree: TreeItem[]) {
    if (broken.current.includes(file)) return selectFile(file)
    repair.close()
    const { kind, id } = ownerOf(file)
    const place = kind === "folder" ? `${id}/` : id
    openLast(tree, kind === "settings" ? lastOpen.current : place)
  }

  function selectCollection() {
    if (broken.current.includes(SETTINGS_FILE)) return selectFile(SETTINGS_FILE)
    if (blocker.current) return selectBlocker()
    environments.close()
    folders.close()
    repair.close()
    runner.close()
    setSelectedId(null)
    setNotice(undefined)
    preferences.openCollection()
  }

  /** Unless it is gone. */
  function openLast(tree: TreeItem[], last?: string) {
    if (
      last &&
      (allRequests(tree).some(({ id }) => id === last) ||
        broken.current.includes(requestFile(last)))
    )
      select(last)
    const path = last?.endsWith("/") && last.slice(0, -1)
    if (path && folderPaths(tree).includes(path)) selectFolder(path)
  }
  /** Closes the runner or the settings of the collection, and shows what they took the place of. */
  function goBack() {
    preferences.closeCollection()
    runner.close()
    openLast(collection?.tree ?? [], lastOpen.current)
  }

  /** For the whole collection, or with only the requests of a folder checked. */
  function selectRunner(folder?: string) {
    environments.close()
    preferences.closeCollection()
    folders.close()
    repair.close()
    setSelectedId(null)
    setNotice(undefined)
    runner.show(folder)
  }

  // The terminal app, an editor, or git may have changed the files meanwhile.
  const readAgain = async () => {
    await writes.current.last
    const { count } = writes.current
    const shared = await call("settings", undefined)
    if (count === writes.current.count) setSettings(shared)
    await preferences.read()
    if (!dir) return setDir(shared.collections[0]?.path ?? "")
    const { tree, environments: listed } = await reload()
    await environments.refresh(listed.map(({ name }) => name))
    if (repair.file !== null) {
      const isBroken = broken.current.includes(repair.file)
      if (isBroken) await repair.read(repair.file)
      // Another app fixed or deleted it.
      else if (!repair.dirty) openOwner(repair.file, tree)
      return
    }
    // Another app broke what is open.
    const open =
      selectedId !== null
        ? !isChanged(selectedId) && requestFile(selectedId)
        : folders.path !== null &&
          !folders.isDirty(folders.path) &&
          folderFile(folders.path)
    if (open && broken.current.includes(open)) return selectFile(open)
    if (selectedId && allRequests(tree).some(({ id }) => id === selectedId))
      await read(selectedId)
    if (folders.path !== null && folderPaths(tree).includes(folders.path))
      await folders.read(folders.path)
  }
  /** Returns whether it could read all. What is not saved stays. */
  const refresh = async () => {
    try {
      await readAgain()
      return true
    } catch (error) {
      setNotice({ text: message(error), error: true })
      return false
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
    const { draft, version, yaml } = current
    if (yaml?.problem)
      return setNotice({ text: problemNotice(yaml.problem), error: true })
    saving.current.add(key)
    const showSaved = noteSaving()
    try {
      const { warning, ...file } = await call("save", {
        dir,
        request: draft,
        text: yaml?.text,
        ...(!overwrite && { version }),
      })
      saves.current++
      showSaved(() =>
        update(key, (open) => ({
          ...file,
          // Keep what was typed while saving.
          draft: open.draft === draft ? file.request : open.draft,
          yaml: open.yaml === yaml ? undefined : open.yaml,
        })),
      )
      setNotice({ text: warning ?? `Saved ${draft.name}` })
      await reload()
    } catch (error) {
      // The dialog stays open and shows it.
      if (overwrite) throw error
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

  const waitForRun = "Wait until the run ends, or stop it"
  const moving = useRef(false)
  async function send() {
    // Until then, it still has its old ID, and so the auth of its old folder.
    if (!current || current.sending || moving.current) return
    if (runner.running) return setNotice({ text: waitForRun })
    if (current.yaml?.problem)
      return setNotice({
        text: problemNotice(current.yaml.problem),
        error: true,
      })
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
      ...(values.curl === undefined
        ? {
            request: source ?? {
              method: values.method as Method,
              ...urlPatch(EMPTY_REQUEST, values.url!),
            },
          }
        : { curl: values.curl }),
    })
    await reload()
    select(id)
  }

  /** After noodle added a collection to the list. */
  async function listed(path: string) {
    const shared = await call("settings", undefined)
    setSettings(shared)
    const found = shared.collections.find((it) => it.path === path)
    return { path, name: found?.name ?? path }
  }

  /** Writes a previewed import. Returns the path of its collection. */
  async function writeImport(plan: number) {
    const { path, counts, active } = await call("writeImport", { plan })
    if (path === dir) await reload()
    else await listed(path)
    setNotice({
      text: active
        ? `Imported ${counts}. The environment ${active} is active.`
        : `Imported ${counts}`,
    })
    return path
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
        yaml: undefined,
        // The other changes stay unsaved.
        draft: isDirty(before)
          ? {
              ...draft,
              id,
              name: file.request.name,
              // In another folder, its old place means nothing.
              ...(parentPath(id) !== parentPath(request.id) && {
                seq: file.request.seq,
              }),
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

  /**
   * Moves a request, or a folder with a "/" at the end of its path. Returns how
   * to find its new place, and that of what is inside.
   */
  async function move(from: string, target: Target) {
    // A held key repeats, and the tree is still the old one.
    if (moving.current) return
    const isMoved = (place: string) => movedPlace(place, from, "") !== place
    const goal = placeIn(target.parent, from)
    /** Only what is open can be there: noodle refuses to replace a file. */
    const isTaken = (place: string) =>
      goal !== from && !isMoved(place) && movedPlace(place, goal, "") !== place
    const inDir = keyOf("")
    const isSending = Object.entries(opened).some(
      ([target, { sending }]) =>
        sending &&
        target.startsWith(inDir) &&
        [isMoved, isTaken].some((is) => is(target.slice(inDir.length))),
    )
    if (isSending)
      return setNotice({
        text: "Wait until the response is here, or cancel it",
      })
    const taken = [
      ...Object.keys(opened).filter((target) => isDirty(opened[target]!)),
      ...folders.unsaved.map(({ key }) => `${key}/`),
    ].find(
      (target) =>
        target.startsWith(inDir) && isTaken(target.slice(inDir.length)),
    )
    if (taken)
      return setNotice({
        text: `"${taken.slice(inDir.length)}" still has unsaved changes there`,
        error: true,
      })
    /** Changes there would be lost when the moved one takes its place. Returns how to undo it. */
    const dropTaken = () => {
      const isDropped = (target: string) =>
        target.startsWith(inDir) && isTaken(target.slice(inDir.length))
      setOpened((all) => pickKeys(all, (target) => !isDropped(target)))
      const restoreFolders = folders.drop((path) => isTaken(`${path}/`))
      return () => {
        setOpened((all) => ({ ...pickKeys(opened, isDropped), ...all }))
        restoreFolders()
      }
    }
    moving.current = true
    const restore = dropTaken()
    const lastBefore = lastOpen.current
    try {
      const {
        to,
        warning,
        requests,
        folders: changed,
      } = await call("move", {
        dir,
        from,
        ...target,
      })
      saves.current++
      // Also after a failure, what is open needs its new place.
      const problem = await reload().then(() => warning, message)
      const isOpen = latest.current.dir === dir
      const follow = (place: string) => movedPlace(place, from, to)
      const followPath = (path: string) => follow(`${path}/`).slice(0, -1)
      // It can be read again since.
      dropTaken()
      setOpened((all) =>
        Object.fromEntries(
          Object.entries(all).map(([target, open]) => {
            if (!target.startsWith(inDir)) return [target, open]
            const id = follow(target.slice(inDir.length))
            const change = requests.find(({ file }) => file.request.id === id)
            const next = {
              ...open,
              request: { ...open.request, id },
              draft: { ...open.draft, id },
            }
            return [
              keyOf(id),
              change ? requestYaml.placed(next, change.was, change.file) : next,
            ]
          }),
        ),
      )
      folders.moved(followPath, changed, isOpen, (path) => isTaken(`${path}/`))
      runner.moved(follow)
      if (problem) setNotice({ text: problem, error: true })
      // What changed while it moved, unless another collection is open by now.
      const { expanded, tabs, folders: before } = isOpen ? latest.current : now
      const open = new Set([
        ...[...expanded].map(followPath),
        ...ancestors(to.replace(/\/$/, "")),
      ])
      const movedTabs = Object.entries(tabs).filter(([id]) => isMoved(id))
      const last = isOpen ? lastOpen.current : lastBefore
      const change = {
        expandedFolders: [...open],
        ...(last && { lastRequest: follow(last) }),
        // New ones with the old names start on the first tabs.
        ...(from !== to && {
          tabs: Object.fromEntries([
            ...movedTabs.map(([id]) => [id, DEFAULT_TABS]),
            ...movedTabs.map(([id, tabs]) => [follow(id), tabs]),
          ]),
          folderTabs: before.tabsAfter(followPath),
        }),
      }
      // Another collection is open by now, but this one reopens there too.
      if (!isOpen)
        return void call("remember", { dir, ...change }).catch(() => {})
      setSelectedId((id) => id && follow(id))
      setExpanded(open)
      setTabs((all) =>
        Object.fromEntries(
          Object.entries(all).map(([id, tabs]) => [follow(id), tabs]),
        ),
      )
      remember(change)
      // What was open there is gone, and a read of the old place finds nothing.
      const { selectedId: shown } = latest.current
      if (shown && (isTaken(shown) || isMoved(shown)))
        read(follow(shown)).catch(() => {})
      return follow
    } catch (error) {
      setNotice({ text: message(error), error: true })
      // What was dropped is still there, with its response.
      restore()
    } finally {
      moving.current = false
    }
  }

  /** The open request goes back to its file. */
  const discard = () => {
    update(key, ({ request }) => ({ draft: request, yaml: undefined }))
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

  /** The requests inside a folder that are open in this session. */
  const openedIn = (path: string) =>
    Object.entries(opened).filter(([target]) =>
      target.startsWith(keyOf(`${path}/`)),
    )
  async function removeFolder() {
    const path = folders.path!
    const { tree } = collection!
    const isInside = (other: string) => other.startsWith(`${path}/`)
    await call("removeFolder", { dir, path })
    const paths = [path, ...folderPaths(tree).filter(isInside)]
    const ids = allRequests(tree)
      .map(({ id }) => id)
      .filter(isInside)
    const gone = new Set(openedIn(path).map(([target]) => target))
    setOpened((all) =>
      Object.fromEntries(
        Object.entries(all).filter(([target]) => !gone.has(target)),
      ),
    )
    folders.forget(path)
    setTabs((all) =>
      Object.fromEntries(Object.entries(all).filter(([id]) => !isInside(id))),
    )
    const open = [...expanded].filter((path) => !paths.includes(path))
    setExpanded(new Set(open))
    // New ones with their names start on the first tabs.
    remember({
      expandedFolders: open,
      tabs: Object.fromEntries(ids.map((id) => [id, DEFAULT_TABS])),
      folderTabs: Object.fromEntries(paths.map((path) => [path, "meta"])),
    })
    await reload()
  }

  const toggleFolder = (path: string) => {
    const next = new Set(expanded)
    if (!next.delete(path)) next.add(path)
    setExpanded(next)
    remember({ expandedFolders: [...next] })
  }

  /** Expands every folder, or collapses them all. */
  const expandAll = (open: boolean) => {
    const next = open ? folderPaths(collection?.tree ?? []) : []
    setExpanded(new Set(next))
    remember({ expandedFolders: next })
  }

  // ── Unsaved changes ─────────────────────────────────────────────────
  const unsavedRequests = Object.entries(opened).filter(([, open]) =>
    isDirty(open),
  )
  /** The requests and folders, in every collection. */
  const unsaved = [
    ...unsavedRequests.map(([key, { request }]) => ({
      key,
      name: request.name,
    })),
    ...folders.unsaved.map(({ key, name }) => ({
      key: `folder ${key}`,
      name: `${name} (folder)`,
    })),
    ...repair.unsaved.map(({ key, name }) => ({ key: `file ${key}`, name })),
  ]
  const hasUnsaved = unsaved.length + environments.unsaved.length > 0
  /** Whether quitting now loses something. */
  const unsavedSettings = preferences.unsaved || storing > 0
  const losesChanges = hasUnsaved || unsavedSettings
  useEffect(() => setUnsaved(losesChanges), [losesChanges])
  const discardAll = () => {
    for (const [target] of unsavedRequests)
      update(target, ({ request }) => ({ draft: request, yaml: undefined }))
    folders.revert()
    repair.revert()
  }

  // Errors stay until they are read.
  useEffect(() => {
    if (!notice || notice.error || notice.stays) return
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
    preferences,
    inSettings,
    inCollection,
    selectCollection,
    inRunner,
    runner,
    selectRunner,
    goBack,
    waitForRun,
    expanded,
    toggleFolder,
    expandAll,
    createFolder,
    folders,
    folder,
    repair,
    selectFile,
    listed,
    selectFolder,
    removeFolder,
    /** A request inside is on its way. */
    folderBusy:
      folders.path !== null &&
      openedIn(folders.path).some(([, { sending }]) => sending),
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
    /** Changes what is open of the request, such as its YAML. */
    updateOpen: (change: Partial<Open>) => update(key, () => change),
    save,
    send,
    cancel,
    create,
    writeImport,
    editRequest,
    move,
    /** A save now would look for the old file. */
    isMoving: () => moving.current,
    discard,
    remove,
    unsaved,
    hasUnsaved,
    losesChanges,
    unsavedSettings,
    discardAll,
    refresh,
    notice,
    setNotice,
  }
}
