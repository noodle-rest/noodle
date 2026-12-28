import { Dialog } from "../components/Dialog"
import type { OpenFolder } from "./useFolders"

export type FolderDialog = "delete" | "discard" | "conflict"

export function FolderDialogs({
  dialog,
  open: { folder },
  requests,
  onRemove,
  onDiscard,
  onOverwrite,
  onError,
  onClose,
}: {
  dialog: FolderDialog
  open: OpenFolder
  /** How many are inside, also in its folders. */
  requests: number
  onRemove: () => Promise<void>
  onDiscard: () => Promise<void>
  onOverwrite: () => Promise<void>
  onError: (error: unknown) => void
  onClose: () => void
}) {
  if (dialog === "delete")
    return (
      <Dialog
        title={`Delete ${folder.name}?`}
        confirm="Delete"
        danger
        onClose={onClose}
        onConfirm={onRemove}
      >
        <p>
          This deletes the folder <code>{folder.path}</code> with everything
          inside
          {requests > 0 &&
            `, also ${requests === 1 ? "1 request" : `${requests} requests`}`}
          .
        </p>
      </Dialog>
    )
  if (dialog === "discard")
    return (
      <Dialog
        title="Discard unsaved changes?"
        confirm="Discard"
        danger
        onClose={onClose}
        onConfirm={onDiscard}
      >
        <p>
          The folder {folder.name} goes back to its saved version. Its requests
          keep their changes.
        </p>
      </Dialog>
    )
  return (
    <Dialog
      title="This folder changed on disk"
      confirm="Keep my version"
      danger
      onClose={onClose}
      onConfirm={onOverwrite}
      extra={{
        label: "Load the file",
        run: () => void onDiscard().catch(onError),
      }}
    >
      <p>
        Another app changed or deleted it after you opened it. Keeping your
        version replaces its <code>folder.yml</code>. Loading the file discards
        your changes.
      </p>
    </Dialog>
  )
}
