import { useRef, useState } from "react"
import { call, NoodleError, type Collection } from "../backend/noodle"
import { problemNotice } from "../editor/yamlDraft"

interface OpenFile {
  /** The text of the file, and the one on the screen. */
  text: string
  draft: string
  version: string
  /** It was read before the upgrade of its collection. */
  old: boolean
  /** What is wrong with the draft. */
  problem?: string
}

const isDirty = ({ text, draft }: OpenFile) => text !== draft

/** The YAML files that noodle cannot read, which open as their text. */
export function useRepair({
  dir,
  covered,
  reload,
  onSettled,
  say,
  onConflict,
}: {
  dir: string
  /** The environment editor takes the place of the file. */
  covered: boolean
  reload: () => Promise<Collection>
  /** After the open file was saved or deleted. */
  onSettled: (file: string, tree: Collection["tree"]) => void
  say: (text: string, error?: boolean) => void
  /** The open file changed since it was read. */
  onConflict: () => void
}) {
  const [file, setFile] = useState<string | null>(null)
  const [all, setAll] = useState<Record<string, OpenFile>>({})
  const [error, setError] = useState("")
  const keyOf = (file: string) => `${dir}\n${file}`
  const key = keyOf(file ?? "")
  const current = file === null || covered ? undefined : all[key]
  const dirty = !!current && isDirty(current)
  const shown = useRef<string | null>(null)
  shown.current = file === null || covered ? null : key
  const saving = useRef(false)
  const latest = useRef(all)
  latest.current = all

  const drop = (key: string) => setAll(({ [key]: _, ...rest }) => rest)

  /** Unsaved changes always win over the file. */
  async function read(file: string) {
    const target = keyOf(file)
    const { text, ...rest } = await call("yamlFile", { dir, file })
    setAll((all) =>
      all[target] && isDirty(all[target])
        ? all
        : { ...all, [target]: { text, draft: text, ...rest } },
    )
  }

  async function save(overwrite = false) {
    if (!current || (!dirty && !overwrite) || saving.current) return
    const { draft, version, old, problem } = current
    if (problem) return say(problemNotice(problem), true)
    saving.current = true
    try {
      const saved = await call("saveYaml", {
        dir,
        file: file!,
        text: draft,
        old,
        ...(!overwrite && { version }),
      })
      setAll((all) =>
        all[key]
          ? {
              ...all,
              [key]: { ...all[key], text: draft, version: saved.version },
            }
          : all,
      )
      say(`Saved ${file}`)
      const { tree } = await reload()
      // What was typed since then stays, and is saved next.
      if (latest.current[key]?.draft !== draft) return
      drop(key)
      if (shown.current === key) onSettled(file!, tree)
    } catch (error) {
      // The dialog stays open and shows it.
      if (overwrite) throw error
      const conflict = error instanceof NoodleError && error.code === "conflict"
      if (conflict && shown.current === key) onConflict()
      else say((error as Error).message, true)
    } finally {
      saving.current = false
    }
  }

  return {
    file,
    current,
    error,
    dirty,
    /** Those with unsaved changes, in every collection. */
    unsaved: Object.entries(all)
      .filter(([, open]) => isDirty(open))
      .map(([key]) => ({ key, name: key.slice(key.indexOf("\n") + 1) })),
    select: (file: string) => {
      setFile(file)
      setError("")
      read(file).catch(
        (error: Error) =>
          shown.current === keyOf(file) && setError(error.message),
      )
    },
    read,
    close: () => setFile(null),
    type: (draft: string) => {
      setAll((all) => ({ ...all, [key]: { ...all[key]!, draft } }))
      call("yamlProblem", { file: file!, text: draft }).then(
        (problem) =>
          setAll((all) =>
            // A newer text has an answer of its own.
            all[key]?.draft === draft
              ? {
                  ...all,
                  [key]: { ...all[key], problem: problem ?? undefined },
                }
              : all,
          ),
        // Saving checks it again.
        () => {},
      )
    },
    save,
    /** The open file goes back to what is on the disk. */
    discard: () => {
      drop(key)
      return read(file!)
    },
    /** Drops every change; the open file is read again. */
    revert: () => {
      setAll({})
      if (file !== null) read(file).catch(() => {})
    },
    remove: async () => {
      await call("removeYaml", { dir, file: file! })
      drop(key)
      const { tree } = await reload()
      onSettled(file!, tree)
    },
  }
}

export type Repair = ReturnType<typeof useRepair>
