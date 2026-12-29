import { useEffect, useRef, useState } from "react"
import type { ClientCertificateProfile } from "../../../src/schema"
import {
  call,
  type AppSettings,
  type CollectionChange,
  type CollectionSettings,
} from "../backend/noodle"
import { isTyping } from "../keyboard/navigation"
import type { AppPage, CollectionTab } from "./pages"

/** A value that is not saved yet, or that noodle refused. */
interface Draft {
  value: unknown
  save: () => Promise<unknown>
  error?: string
}

/** What is on the disk. Collection stays undefined until it is read. */
interface Saved {
  app?: AppSettings
  collection?: CollectionSettings & { dir: string }
}

/** One setting: its value with what is typed, and how to change it. */
export interface Field<T = string> {
  value: T
  /** Why noodle did not save it. */
  error?: string
  change: (value: T) => void
  onBlur: () => void
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * The settings of the app and of the open collection. Each one saves by itself,
 * like in the terminal app: a text when it loses the focus, the others at once.
 */
export function useSettings({
  dir,
  refresh,
  say,
}: {
  dir: string
  /** Reads what the window shows again, which includes `read`. */
  refresh: () => Promise<unknown>
  say: (text: string, error?: boolean) => void
}) {
  /** The open page of the window, or null while it is closed. */
  const [page, setPage] = useState<AppPage | null>(null)
  const lastPage = useRef<AppPage>("appearance")
  /** Whether the collection is open, in the place of a request. */
  const [inCollection, setInCollection] = useState(false)
  const [tab, openTab] = useState<CollectionTab>("General")
  const isOpen = page !== null || inCollection
  const [saved, setSaved] = useState<Saved>({})
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const latest = useRef(drafts)
  const place = useRef({ dir, isOpen })
  place.current = { dir, isOpen }

  /** The last read; an older one may answer later. */
  const reading = useRef({})
  async function read() {
    if (!place.current.isOpen) return
    const own = (reading.current = {})
    const { dir } = place.current
    let failure: unknown
    const [app, collection] = await Promise.all([
      call("appSettings", undefined),
      // Those of the app also open when the folder of the collection is gone.
      dir
        ? call("collectionSettings", { dir }).catch((error): undefined => {
            failure = error
          })
        : undefined,
    ])
    if (reading.current !== own) return
    setSaved({ app, collection: collection && { ...collection, dir } })
    if (failure) throw failure
  }

  /**
   * What each certificate became, in order, for a change that waited while
   * another was saved. Here, because the tab can close meanwhile.
   */
  const changedCertificates = useRef<
    { from: string; to: ClientCertificateProfile }[]
  >([])

  // In order, because each change starts from what the one before saved.
  const last = useRef<Promise<unknown>>(Promise.resolve())
  /** How many wait or run: closing the window now would lose them. */
  const [pending, setPending] = useState(0)
  const write = (change: () => Promise<{ warning?: string } | unknown>) => {
    setPending((count) => count + 1)
    const done = last.current
      .then(async () => {
        const result = (await change()) as { warning?: string } | null
        await refresh()
        if (result?.warning) say(result.warning, true)
      })
      .finally(() => setPending((count) => count - 1))
    last.current = done.catch(() => {})
    return done
  }

  const put = (key: string, draft?: Draft) => {
    latest.current = { ...latest.current }
    if (draft) latest.current[key] = draft
    else delete latest.current[key]
    setDrafts(latest.current)
  }
  const saving = useRef(new WeakSet<Draft>())
  async function commit(key: string) {
    const draft = latest.current[key]
    if (!draft || saving.current.has(draft)) return
    saving.current.add(draft)
    let error: string | undefined
    await write(draft.save).catch((reason: Error) => {
      error = reason.message
    })
    // Not what was typed since.
    if (latest.current[key] === draft)
      put(key, error === undefined ? undefined : { ...draft, error })
  }

  // The focus does not always leave a text before its page closes.
  useEffect(
    () => () => {
      for (const [key, { error }] of Object.entries(latest.current))
        if (!error) void commit(key)
    },
    [page, inCollection, tab, dir],
  )
  useEffect(() => {
    if (page) lastPage.current = page
  }, [page])
  useEffect(() => {
    read().catch((error: Error) => say(error.message, true))
  }, [page === null, inCollection, dir])

  const collection =
    saved.collection?.dir === dir ? saved.collection : undefined

  return {
    fail: (error: Error) => say(error.message, true),
    page,
    open: (page?: AppPage) => setPage(page ?? lastPage.current),
    close: () => setPage(null),
    inCollection,
    openCollection: () => setInCollection(true),
    closeCollection: () => setInCollection(false),
    tab,
    openTab,
    read,
    write,
    app: saved.app,
    collection,
    changedCertificates,
    changeCollection: (change: CollectionChange) =>
      call("changeCollection", { dir, change }),
    /** Whether something is typed or changed that is not saved. */
    unsaved: Object.keys(drafts).length > 0 || pending > 0,
    /** Whether a change is still being saved. */
    saving: pending > 0,
    /** Whether a value was refused: of the collection, or of the app. */
    hasRefused: (owner: string) =>
      Object.entries(drafts).some(
        ([key, { error }]) => error && key.startsWith(`${owner}\n`),
      ),
    /** Saves what is being typed. */
    commitAll: () => {
      for (const key of Object.keys(latest.current)) void commit(key)
    },
    commit,
    /** Forgets what is typed in the fields whose names start like this. */
    drop: (start: string) => {
      for (const key of Object.keys(latest.current))
        if (key.startsWith(start)) put(key)
    },
    field<T>(
      key: string,
      saved: T,
      save: (value: T) => Promise<unknown>,
    ): Field<T> {
      const draft = drafts[key]
      return {
        value: draft ? (draft.value as T) : saved,
        error: draft?.error,
        change(value: T) {
          // What a person typed can be checked before noodle gets it.
          put(key, { value, save: async () => save(value) })
          if (!document.activeElement || !isTyping(document.activeElement))
            void commit(key)
        },
        onBlur() {
          const draft = latest.current[key]
          // What waits to be saved can still replace the value that is shown.
          if (draft && !pending && same(draft.value, saved)) put(key)
          else void commit(key)
        },
      }
    },
  }
}

export type SettingsState = ReturnType<typeof useSettings>
