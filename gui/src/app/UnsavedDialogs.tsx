import { quit } from "../backend/noodle"
import { Dialog } from "../components/Dialog"

/** The dialogs about everything with unsaved changes. */
export function UnsavedDialogs({
  dialog,
  unsaved,
  environments,
  settings,
  nextCollection,
  onDiscardAll,
  onUpdate,
  onSwitch,
  onClose,
}: {
  dialog: "discard-all" | "quit" | "update" | "switch"
  /** The requests and folders. */
  unsaved: { key: string; name: string }[]
  /** Their names. */
  environments: string[]
  /** A setting could not be saved. */
  settings: boolean
  /** The name of the collection to switch to. */
  nextCollection: string
  onDiscardAll: () => void
  onUpdate: () => void
  onSwitch: () => void
  onClose: () => void
}) {
  const names = unsaved.map(({ key, name }) => <li key={key}>{name}</li>)
  const allNames = (
    <ul>
      {names}
      {environments.map((name) => (
        <li key={`environment ${name}`}>{name} (environment)</li>
      ))}
    </ul>
  )
  if (dialog === "discard-all")
    return (
      <Dialog
        title="Discard all unsaved changes?"
        confirm="Discard"
        danger
        onClose={onClose}
        onConfirm={onDiscardAll}
      >
        <p>These go back to their saved version:</p>
        <ul>{names}</ul>
      </Dialog>
    )
  if (dialog === "quit" || dialog === "update")
    return (
      <Dialog
        title={
          dialog === "quit" ? "Quit without saving?" : "Restart without saving?"
        }
        confirm={dialog === "quit" ? "Quit" : "Restart"}
        danger
        onClose={onClose}
        onConfirm={dialog === "quit" ? quit : onUpdate}
      >
        <p>These have unsaved changes:</p>
        {allNames}
        {settings && <p>A setting that is not saved.</p>}
      </Dialog>
    )
  return (
    <Dialog
      title={`Switch to ${nextCollection}?`}
      confirm="Discard"
      danger
      onClose={onClose}
      onConfirm={onSwitch}
    >
      <p>This discards the unsaved changes of:</p>
      {allNames}
    </Dialog>
  )
}
