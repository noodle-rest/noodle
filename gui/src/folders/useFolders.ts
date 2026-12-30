import { useRef, useState } from "react"
import { flushSync } from "react-dom"
import { folderOf, parseFolderFields } from "../../../src/folderFields"
import { lang } from "../../../src/lang"
import type { FolderFieldKind } from "../../../src/ui/editMode"
import { getVisibleFolderTabs } from "../../../src/ui/requestTabContent"
import {
  call,
  NoodleError,
  type Collection,
  type FolderFields,
  type FolderFile,
} from "../backend/noodle"
import { problemNotice, yamlDraft, type WithYaml } from "../editor/yamlDraft"
import { noteSaving } from "../keyboard/navigation"
import { pickKeys } from "../requests/tree"

export interface OpenFolder extends FolderFile, WithYaml {
  draft: FolderFields
}

export const folderYaml = yamlDraft<FolderFields, FolderFile, OpenFolder>({
  kind: "folder",
  saved: ({ folder }) => folder,
  parse: (text, { path }) => parseFolderFields(path, text),
  serialize: (draft) => lang.serializeFolder(folderOf(draft)),
})
const { isDirty } = folderYaml

type Tabs = Collection["folderTabs"]

/** The folders of a collection with their unsaved changes. The requests inside are not part of them. */
export function useFolders({
  dir,
  covered,
  reload,
  rememberTabs,
  say,
  onConflict,
}: {
  dir: string
  /** The environment editor takes the place of the folder. */
  covered: boolean
  reload: () => Promise<unknown>
  rememberTabs: (tabs: Tabs) => void
  say: (text: string, error?: boolean) => void
  /** The file of the open folder changed since it was read. */
  onConflict: () => void
}) {
  /** The folder on the screen, or null while a request has its place. */
  const [path, setPath] = useState<string | null>(null)
  const [all, setAll] = useState<Record<string, OpenFolder>>({})
  const [error, setError] = useState("")
  const [tabs, setTabs] = useState<Tabs>({})
  /** The tabs that were open in this session, which stay in view when empty. */
  const [revealed, setRevealed] = useState<Record<string, FolderFieldKind[]>>(
    {},
  )
  const keyOf = (path: string) => `${dir}\n${path}`
  const key = keyOf(path ?? "")
  const current = path === null || covered ? undefined : all[key]
  const dirty = !!current && isDirty(current)
  const tab = tabs[path ?? ""] ?? "meta"
  const shown = useRef<string | null>(null)
  shown.current = path === null || covered ? null : key
  const saving = useRef(new Set<string>())
  /** Counts the finished saves. */
  const saves = useRef(0)
  /** The last read of each folder; an older one may answer later. */
  const reads = useRef<Record<string, object>>({})

  const update = (
    target: string,
    change: (open: OpenFolder) => Partial<OpenFolder>,
  ) =>
    setAll((all) =>
      all[target]
        ? { ...all, [target]: { ...all[target], ...change(all[target]) } }
        : all,
    )

  /** Reads folder.yml; unsaved changes always win over it. */
  async function read(path: string): Promise<void> {
    const target = keyOf(path)
    const before = saves.current
    const own = (reads.current[target] = {})
    const file = await call("folder", { dir, path })
    if (reads.current[target] !== own) return
    // It may hold what the file had before a save.
    if (before !== saves.current)
      return shown.current === target ? read(path) : undefined
    const add = (all: Record<string, OpenFolder>) => {
      const open = all[target]
      if (open && (isDirty(open) || open.version === file.version)) return all
      const { inYaml } = open ?? {}
      return { ...all, [target]: { ...file, inYaml, draft: file.folder } }
    }
    flushSync(() => setAll(add)) // It is on the page for who waits for it.
  }

  /** With its last tab, or another one that is always in view. */
  function select(path: string, tab?: FolderFieldKind) {
    setPath(path)
    if (tab) {
      // YAML with a problem stays, because closing it would lose the text.
      update(keyOf(path), ({ yaml }) =>
        yaml?.problem ? {} : { inYaml: false },
      )
      setTabs((all) => ({ ...all, [path]: tab }))
      rememberTabs({ [path]: tab })
    }
    setError("")
    return read(path).catch(
      (error: Error) =>
        shown.current === keyOf(path) && setError(error.message),
    )
  }

  async function save(overwrite = false) {
    if (!current || (!dirty && !overwrite) || saving.current.has(key)) return
    const { draft, version, yaml } = current
    if (yaml?.problem) return say(problemNotice(yaml.problem), true)
    saving.current.add(key)
    const showSaved = noteSaving()
    try {
      const { warning, ...file } = await call("saveFolder", {
        dir,
        folder: draft,
        text: yaml?.text,
        ...(!overwrite && { version }),
      })
      saves.current++
      showSaved(() =>
        update(key, (open) => ({
          ...file,
          // Keep what was typed while saving.
          draft: open.draft === draft ? file.folder : open.draft,
          yaml: open.yaml === yaml ? undefined : open.yaml,
        })),
      )
      say(warning ?? `Saved ${file.folder.name}`)
      await reload()
    } catch (error) {
      // The dialog stays open and shows it.
      if (overwrite) throw error
      const conflict = error instanceof NoodleError && error.code === "conflict"
      // The dialog is about the open folder.
      if (conflict && shown.current === key) onConflict()
      else
        say(
          conflict
            ? `${draft.name} changed on disk, so it is not saved`
            : (error as Error).message,
          true,
        )
    } finally {
      saving.current.delete(key)
    }
  }

  return {
    path,
    current,
    error,
    dirty,
    isDirty: (path: string) => {
      const open = all[keyOf(path)]
      return !!open && isDirty(open)
    },
    /** Those with unsaved changes, in every collection. */
    unsaved: Object.entries(all)
      .filter(([, open]) => isDirty(open))
      .map(([key, { folder }]) => ({ key, name: folder.name })),
    tab,
    tabs: getVisibleFolderTabs(
      current?.draft ?? null,
      tab,
      revealed[path ?? ""],
    ),
    openTab: (next: FolderFieldKind) => {
      // Removing its script must not close a tab that was open.
      setRevealed((all) => ({
        ...all,
        [path!]: [...(all[path!] ?? []), tab, next],
      }))
      setTabs((all) => ({ ...all, [path!]: next }))
      rememberTabs({ [path!]: next })
    },
    /** For another collection. */
    start: (tabs: Tabs) => {
      setTabs(tabs)
      setRevealed({})
    },
    select,
    read,
    close: () => setPath(null),
    edit: (patch: Partial<FolderFields>) =>
      update(key, ({ draft }) => ({
        draft: { ...draft, ...patch },
        yaml: undefined,
      })),
    /** Changes what is open of the folder, such as its YAML. */
    updateOpen: (change: Partial<OpenFolder>) => update(key, () => change),
    save,
    /** The open folder goes back to its file. */
    discard: () => {
      update(key, ({ folder }) => ({ draft: folder, yaml: undefined }))
      return read(path!)
    },
    /** Drops every change without reading the files again. */
    revert: () =>
      setAll((all) =>
        Object.fromEntries(
          Object.entries(all).map(([key, open]) => [
            key,
            { ...open, draft: open.folder, yaml: undefined },
          ]),
        ),
      ),
    /** The tabs to store after a move; the old paths start on the first tab again. */
    tabsAfter: (follow: (path: string) => string): Tabs => {
      const moved = Object.entries(tabs).filter(
        ([path]) => follow(path) !== path,
      )
      return Object.fromEntries([
        ...moved.map(([path]) => [path, "meta"]),
        ...moved.map(([path, tab]) => [follow(path), tab]),
      ])
    },
    /** Before another folder takes these paths. Returns how to undo it. */
    drop: (isTaken: (path: string) => boolean) => {
      const inDir = keyOf("")
      const isDropped = (key: string) =>
        key.startsWith(inDir) && isTaken(key.slice(inDir.length))
      setAll((all) => pickKeys(all, (key) => !isDropped(key)))
      return () => setAll((now) => ({ ...pickKeys(all, isDropped), ...now }))
    },
    /** After a move: `follow` gives the new path of a folder. Another collection can be open by now. */
    moved: (
      follow: (path: string) => string,
      changed: { was: string; file: FolderFile }[],
      isOpen: boolean,
      /** Whether the moved folder is there now, so that what was open there is out of date. */
      isTaken: (path: string) => boolean,
    ) => {
      const followKeys = <T>(all: Record<string, T>, prefix = "") =>
        Object.fromEntries(
          Object.entries(all).map(([key, value]) => [
            key.startsWith(prefix)
              ? prefix + follow(key.slice(prefix.length))
              : key,
            value,
          ]),
        )
      const inDir = keyOf("")
      const isMoved = (key: string) =>
        key.startsWith(inDir) &&
        follow(key.slice(inDir.length)) !== key.slice(inDir.length)
      // A read of the old path would find nothing.
      reads.current = Object.fromEntries(
        Object.entries(reads.current).filter(([key]) => !isMoved(key)),
      )
      saves.current++
      // It may still wait for that read, or show what was there before.
      const open = shown.current?.startsWith(inDir)
        ? shown.current.slice(inDir.length)
        : undefined
      if (open !== undefined && (follow(open) !== open || isTaken(open)))
        read(follow(open)).catch(() => {})
      if (isOpen) {
        setPath((path) => path && follow(path))
        setTabs((all) => followKeys(all))
        setRevealed((all) => followKeys(all))
      }
      setAll((all) =>
        Object.fromEntries(
          Object.entries(followKeys(all, inDir)).map(([key, open]) => {
            if (!key.startsWith(inDir)) return [key, open]
            const path = key.slice(inDir.length)
            const change = changed.find(({ file }) => file.folder.path === path)
            const next = {
              ...open,
              folder: { ...open.folder, path },
              draft: { ...open.draft, path },
            }
            return [
              key,
              change ? folderYaml.placed(next, change.was, change.file) : next,
            ]
          }),
        ),
      )
    },
    /** After the folder was deleted; new ones with these names start on the first tab. */
    forget: (path: string) => {
      // Also those inside that another app deleted before.
      const without = <T>(all: Record<string, T>, gone: string) =>
        Object.fromEntries(
          Object.entries(all).filter(
            ([key]) => key !== gone && !key.startsWith(`${gone}/`),
          ),
        )
      setPath(null)
      reads.current = without(reads.current, keyOf(path))
      setAll((all) => without(all, keyOf(path)))
      setTabs((all) => without(all, path))
      setRevealed((all) => without(all, path))
    },
  }
}

export type Folders = ReturnType<typeof useFolders>
