import { useRef, useState } from "react"
import { NoodleError } from "../backend/noodle"
import { Select, Setting, Switch } from "../components/controls"
import { Dialog, NameField } from "../components/Dialog"
import { colorOptions } from "./colors"
import type { Environments } from "./useEnvironments"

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
  if (dialog === "new-environment")
    return (
      <Dialog
        title="New environment"
        confirm="Create"
        onClose={onClose}
        onConfirm={({ name, color }) => create(color!, name!)}
      >
        <NameField />
        <label>
          <span>Color</span>
          <Select name="color" options={colorOptions()} />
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
        <NameField value={`${name} copy`} />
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
