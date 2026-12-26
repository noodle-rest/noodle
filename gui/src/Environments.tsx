import { Plus } from "lucide-react"
import { useRef, useState } from "react"
import { VALID_COLORS } from "../../src/env/constants"
import { Select, Setting, Switch } from "./controls"
import { Dialog } from "./Dialog"
import { call, NoodleError, type EnvironmentFile } from "./noodle"
import { RowsEditor } from "./RowsEditor"

/** The color comes from a file, so only a theme color name may enter the style. */
export const colorOf = (color = "") =>
  VALID_COLORS.has(color) ? `var(--${color})` : "var(--muted)"

const COLORS = ["", ...VALID_COLORS].map((color) => ({
  id: color,
  label: color || "No color",
  dot: colorOf(color),
}))

/** The letters of the jump mode. */
export const ENVIRONMENT_JUMPS = { name: "m", color: "c", variables: "v" }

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
    })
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

export type EnvironmentDialog =
  | "new-environment"
  | "duplicate"
  | "delete"
  | "discard"
  | "conflict"
  | "leave"

/** Saves, and asks what to do when the file changed meanwhile. */
export const saveOrAsk = (
  environments: Environments,
  ask: (dialog: EnvironmentDialog) => void,
) =>
  environments.save().catch((error) => {
    if (!(error instanceof NoodleError && error.code === "conflict"))
      return environments.fail(error)
    // The dialog is about the environment in the editor.
    const name = environments.current?.file.name
    if (environments.isShown()) ask("conflict")
    else environments.fail(`${name} changed on disk, so it is not saved`)
  })

export function EnvironmentList({
  environments,
  list,
  onSelect,
  onMenu,
  onNew,
}: {
  environments: Environments
  list: { name: string; color?: string }[]
  /** Opens another environment, with its actions if there is a place for them. */
  onSelect: (name: string, menuAt?: { x: number; y: number }) => void
  onMenu: (at: { x: number; y: number }) => void
  onNew: () => void
}) {
  const { name: open, current, isDirty } = environments
  return (
    <ul style={{ "--depth": 0 } as React.CSSProperties}>
      {list.map(({ name, color }) => (
        <li key={name}>
          <button
            className="row"
            aria-current={name === open}
            onClick={() => (name !== open || !current) && onSelect(name)}
            onContextMenu={(event) => {
              event.preventDefault()
              const at = { x: event.clientX, y: event.clientY }
              // The actions work on the open environment.
              if (name === open) onMenu(at)
              else onSelect(name, at)
            }}
          >
            <span
              className="dot color"
              style={{
                background: colorOf(
                  name === open && current ? current.draft.color : color,
                ),
              }}
            />
            <span className="name">{name}</span>
            {isDirty(name) && (
              <span
                className="dot"
                role="img"
                aria-label="Unsaved changes"
                title="Unsaved changes"
              />
            )}
          </button>
        </li>
      ))}
      <li>
        <button className="row" onClick={onNew}>
          <Plus size={14} />
          <span className="name">New environment</span>
        </button>
      </li>
    </ul>
  )
}

export function EnvironmentEditor({
  environments,
}: {
  environments: Environments
}) {
  const { name, visit, current, edit, reveal } = environments
  if (!current)
    return (
      <>
        <div className="url" />
        <p className="empty">
          {name ? "Loading…" : "No environments yet. Create one in the list."}
        </p>
      </>
    )
  const { draft } = current
  return (
    <>
      <div className="url" data-pane="url" tabIndex={-1}>
        <div className="title" data-jump={ENVIRONMENT_JUMPS.name}>
          <input
            aria-label="Environment name"
            placeholder="Environment name"
            spellCheck={false}
            value={draft.name}
            onChange={(event) => edit({ name: event.target.value })}
          />
        </div>
        <Select
          look="badge"
          jump={ENVIRONMENT_JUMPS.color}
          aria-label="Color"
          options={COLORS}
          value={draft.color ?? ""}
          onChange={(color) => edit({ color: color || undefined })}
        />
      </div>
      <section
        className="pane"
        data-pane="request"
        data-jump={ENVIRONMENT_JUMPS.variables}
        aria-label="Variables"
        tabIndex={-1}
      >
        <RowsEditor
          key={visit}
          nouns="variable"
          rows={draft.rows}
          onChange={(rows) =>
            edit({
              rows: rows.map((row) => ({
                ...row,
                type: row.type === "secret" ? "secret" : "text",
              })),
            })
          }
          reveal={reveal}
        />
      </section>
    </>
  )
}

export function EnvironmentDialogs({
  environments,
  dialog,
  onLeave,
  onClose,
}: {
  environments: Environments
  dialog: EnvironmentDialog
  /** Goes where the user was going, once the changes are discarded. */
  onLeave: () => void
  onClose: () => void
}) {
  const { current, discard, revert, create, duplicate, remove, save } =
    environments
  const leaves = useRef(false)
  const [copies, setCopies] = useState(false)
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
  if (dialog === "new-environment")
    return (
      <Dialog
        title="New environment"
        confirm="Create"
        onClose={onClose}
        onConfirm={({ name, color }) => create(color!, name!)}
      >
        {nameField()}
        <label>
          <span>Color</span>
          <Select name="color" options={COLORS} />
        </label>
      </Dialog>
    )
  if (!current) return null
  const { name, rows } = current.file
  if (dialog === "duplicate")
    return (
      <Dialog
        title={`Duplicate ${name}`}
        confirm="Duplicate"
        onClose={onClose}
        onConfirm={(values) => duplicate(values.name!, copies)}
      >
        {nameField(`${name} copy`)}
        {rows.some(({ type }) => type === "secret") && (
          <Setting label="Copy the secret values">
            {(field) => (
              <Switch {...field} checked={copies} onChange={setCopies} />
            )}
          </Setting>
        )}
      </Dialog>
    )
  if (dialog === "delete")
    return (
      <Dialog
        title={`Delete ${name}?`}
        confirm="Delete"
        danger
        onClose={onClose}
        onConfirm={remove}
      >
        <p>
          This deletes <code>{name}.env</code> and its stored secrets.
        </p>
      </Dialog>
    )
  if (dialog === "discard" || dialog === "leave")
    return (
      <Dialog
        title="Discard unsaved changes?"
        confirm="Discard"
        danger
        onClose={() => {
          onClose()
          if (leaves.current) onLeave()
        }}
        onConfirm={() => {
          if (dialog === "discard") return discard()
          revert()
          leaves.current = true
        }}
      >
        <p>{name} goes back to its saved version.</p>
      </Dialog>
    )
  return (
    <Dialog
      title="This environment changed on disk"
      confirm="Keep my version"
      danger
      onClose={onClose}
      onConfirm={() => save(true)}
      extra={{
        label: "Load the file",
        run: () => void discard().catch(environments.fail),
      }}
    >
      <p>
        Another app changed or deleted it after you opened it. Keeping your
        version replaces the file, and deletes the stored values of secrets that
        your version does not have. Loading the file discards your changes.
      </p>
    </Dialog>
  )
}
