import { useRef, useState } from "react"
import { flushSync } from "react-dom"
import { call, type EnvironmentFile } from "../backend/noodle"
import { noteSaving } from "../keyboard/navigation"

interface OpenEnvironment {
  file: EnvironmentFile
  draft: EnvironmentFile
}

const isDirty = ({ file, draft }: OpenEnvironment) =>
  file !== draft && JSON.stringify(file) !== JSON.stringify(draft)

/** The file groups its rows by kind; on screen they stay where they were. */
export function inOrder(
  file: EnvironmentFile,
  before: EnvironmentFile["rows"] = [],
): EnvironmentFile {
  const at = ({ name }: { name: string }) =>
    before.findIndex((row) => row.name.trim() === name) >>> 0 // New ones go last.
  return { ...file, rows: file.rows.toSorted((a, b) => at(a) - at(b)) }
}

/** What was typed during a save, on top of the rows that are now in the file. */
export function keepTyped(
  typed: EnvironmentFile["rows"],
  sent: EnvironmentFile["rows"],
  saved: EnvironmentFile["rows"],
) {
  return typed.map((row) => {
    const before = sent.find((it) =>
      row.origin ? it.origin === row.origin : it.name === row.name,
    )
    const now = saved.find(({ name }) => name === before?.name.trim())
    if (!before || !now) return row
    const { origin, status } = now
    // A secret that is stored now must not be sent, and so stored, again.
    const value = row.value === before.value ? now.value : row.value
    return { ...row, origin, status, value }
  })
}

/** The rows with this variable turned on, at the end when it is new. A secret stays one. */
export function withVariable(
  rows: EnvironmentFile["rows"],
  name: string,
  change: Partial<EnvironmentFile["rows"][number]> = {},
) {
  const set = (row: EnvironmentFile["rows"][number]) => ({
    ...row,
    enabled: true,
    ...change,
    ...(row.type === "secret" && { type: "secret" as const }),
  })
  return rows.some((row) => row.name.trim() === name)
    ? rows.map((row) => (row.name.trim() === name ? set(row) : row))
    : [...rows, set({ name, value: "", enabled: true, type: "text" })]
}

/** The environments of a collection with their unsaved changes. */
export function useEnvironments({
  dir,
  names,
  active,
  reload,
  say,
}: {
  dir: string
  names: string[]
  active?: string
  reload: () => Promise<unknown>
  say: (text: string, error?: boolean) => void
}) {
  /** The environment in the editor, empty when there is none; null while it is closed. */
  const [name, setName] = useState<string | null>(null)
  /** Changes with each selection, but not when a save renames the environment. */
  const [visit, setVisit] = useState(0)
  const [all, setAll] = useState<Record<string, OpenEnvironment>>({})
  const saving = useRef(new Set<string>())
  /** Counts the finished saves. */
  const saves = useRef(0)
  const keyOf = (name: string) => `${dir}\n${name}`
  const key = keyOf(name ?? "")
  const shown = useRef<string | null>(key)
  shown.current = name === null ? null : key
  const current = name === null ? undefined : all[key]
  const dirty = !!current && isDirty(current)
  /** With unsaved changes, but renamed or deleted by another app. */
  const missing = Object.entries(all)
    .filter(([key, open]) => key === keyOf(open.file.name) && isDirty(open))
    .map(([, { file }]) => file)
    .filter(({ name }) => !names.includes(name))

  const fail = (error: unknown) =>
    say(error instanceof Error ? error.message : String(error), true)
  const forget = (name: string) =>
    setAll(({ [keyOf(name)]: _, ...rest }) => rest)
  const show = (file: EnvironmentFile) =>
    setAll((all) => ({ ...all, [keyOf(file.name)]: { file, draft: file } }))

  /** Reads the file; unsaved changes always win over it. */
  async function read(name: string): Promise<void> {
    const before = saves.current
    const loaded = await call("environment", { dir, name })
    // It may hold what the file had before a save, which can also rename it.
    if (before !== saves.current)
      return shown.current === keyOf(name) ? read(name) : undefined
    setAll((all) => {
      const open = all[keyOf(name)]
      if (open && isDirty(open)) return all
      const file = inOrder(loaded, open?.file.rows)
      return { ...all, [keyOf(name)]: { file, draft: file } }
    })
  }
  function select(name: string) {
    setName(name)
    setVisit((visit) => visit + 1)
    if (name) read(name).catch(fail)
  }

  async function save(overwrite = false) {
    // A held key repeats, and the second save would find a changed file.
    if (!current || (!dirty && !overwrite) || saving.current.has(key)) return
    const { file, draft } = current
    saving.current.add(key)
    const showSaved = noteSaving()
    const { warning, ...written } = await call("saveEnvironment", {
      dir,
      name: file.name,
      draft,
      ...(!overwrite && { version: file.version }),
    }).finally(() => {
      saving.current.delete(key)
      saves.current++
    })
    const saved = inOrder(written, draft.rows)
    showSaved(() =>
      setAll(({ [key]: open, ...rest }) => {
        const rows = keepTyped(open!.draft.rows, draft.rows, saved.rows)
        const newer = { ...open!.draft, rows, version: saved.version }
        return {
          ...rest,
          [keyOf(saved.name)]: {
            file: saved,
            draft: open!.draft === draft ? saved : newer,
          },
        }
      }),
    )
    // Another collection can have one with this name.
    if (shown.current === key) setName(saved.name)
    say(warning ?? `Saved ${saved.name}`)
    await reload()
  }

  return {
    name,
    visit,
    current,
    missing,
    /** Whether this one is still in the editor. */
    isShown: () => shown.current === key,
    dirty,
    isDirty: (name: string) => {
      const open = all[keyOf(name)]
      return !!open && isDirty(open)
    },
    /** The names of those with unsaved changes, in every collection. */
    unsaved: Object.values(all)
      .filter(isDirty)
      .map(({ file }) => file.name),
    open: () => select(active ?? names[0] ?? ""),
    /** Opens the active one with this variable, which is new or was off if needed. */
    openVariable: async (variable: string) => {
      const target = keyOf(active!)
      setName(active!)
      setVisit((visit) => visit + 1)
      await read(active!).catch(fail)
      // The user may have left it by now.
      if (shown.current !== target) return
      flushSync(() =>
        setAll((all) => {
          const open = all[target]
          if (!open) return all
          const draft = {
            ...open.draft,
            rows: withVariable(open.draft.rows, variable),
          }
          return { ...all, [target]: { ...open, draft } }
        }),
      )
    },
    /** Saves a value for a variable, without the editor and what is unsaved there. */
    define: async (
      name: string,
      variable: string,
      change: { value: string; type: "text" | "secret" },
    ) => {
      const file = await call("environment", { dir, name })
      const { warning, ...saved } = await call("saveEnvironment", {
        dir,
        name,
        draft: { ...file, rows: withVariable(file.rows, variable, change) },
        version: file.version,
      }).finally(() => saves.current++)
      setAll((all) => {
        const open = all[keyOf(name)]
        // Another app changed it too, which its next save has to say.
        if (!open || (isDirty(open) && open.file.version !== file.version))
          return all
        const next = inOrder(saved, open.file.rows)
        const row = next.rows.find((row) => row.name === variable)!
        const draft = isDirty(open)
          ? {
              ...open.draft,
              version: saved.version,
              rows: withVariable(open.draft.rows, variable, row),
            }
          : next
        return { ...all, [keyOf(name)]: { file: next, draft } }
      })
      await reload()
      const staysSecret =
        change.type === "text" &&
        file.rows.some((row) => row.name === variable && row.type === "secret")
      say(
        warning ??
          `Saved ${variable} in ${name}${staysSecret ? ", as the secret that it is" : ""}`,
      )
    },
    close: () => setName(null),
    select,
    /** After the files changed: another one, when this one is gone. */
    refresh: async (next: string[]) => {
      if (saving.current.size || name === null) return
      if (next.includes(name)) return read(name)
      if (!dirty) return select(next[0] ?? "")
      if (names.includes(name))
        say(
          `Another app renamed or deleted ${name}. Save to write it again, or discard your changes.`,
          true,
        )
    },
    edit: (patch: Partial<EnvironmentFile>) =>
      setAll((all) => {
        const open = all[key]
        if (!open) return all
        return {
          ...all,
          [key]: { ...open, draft: { ...open.draft, ...patch } },
        }
      }),
    save,
    /** Drops every change without reading the files again. */
    revert: () =>
      setAll((all) =>
        Object.fromEntries(
          Object.entries(all).map(([key, { file }]) => [
            key,
            { file, draft: file },
          ]),
        ),
      ),
    discard: async () => {
      if (names.includes(name!))
        return show(await call("environment", { dir, name: name! }))
      forget(name!)
      select(names[0] ?? "")
      say(`Discarded ${name}`)
    },
    create: async (color: string, name: string) => {
      const made = await call("createEnvironment", {
        dir,
        name,
        ...(color && { color }),
      })
      await reload()
      select(made.name)
    },
    duplicate: async (target: string, copySecrets: boolean) => {
      const source = name!
      const made = await call("cloneEnvironment", {
        dir,
        source,
        name: target,
        copySecrets,
      })
      await reload()
      select(made.name)
    },
    remove: async () => {
      await call("deleteEnvironment", { dir, name: name! })
      forget(name!)
      await reload()
      select(names.find((it) => it !== name) ?? "")
    },
    reveal: (secret: string) =>
      call("revealSecret", { dir, name: current!.file.name, secret }).catch(
        fail,
      ),
    fail,
  }
}

export type Environments = ReturnType<typeof useEnvironments>
