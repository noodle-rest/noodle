import { quit } from "../backend/noodle"
import { Dialog } from "../components/Dialog"

/** The dialogs about everything with unsaved changes. */
export function UnsavedDialogs({
  dialog,
  requests,
  environments,
  nextCollection,
  onDiscardRequests,
  onSwitch,
  onClose,
}: {
  dialog: "discard-all" | "quit" | "switch"
  requests: { key: string; name: string }[]
  /** Their names. */
  environments: string[]
  /** The name of the collection to switch to. */
  nextCollection: string
  onDiscardRequests: () => void
  onSwitch: () => void
  onClose: () => void
}) {
  const requestNames = requests.map(({ key, name }) => (
    <li key={key}>{name}</li>
  ))
  const allNames = (
    <ul>
      {requestNames}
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
        onConfirm={onDiscardRequests}
      >
        <p>These requests go back to their saved version:</p>
        <ul>{requestNames}</ul>
      </Dialog>
    )
  if (dialog === "quit")
    return (
      <Dialog
        title="Quit without saving?"
        confirm="Quit"
        danger
        onClose={onClose}
        onConfirm={quit}
      >
        <p>These have unsaved changes:</p>
        {allNames}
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
