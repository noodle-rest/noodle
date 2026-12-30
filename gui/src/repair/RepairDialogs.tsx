import { Dialog } from "../components/Dialog"
import { ownerOf } from "./files"
import type { Repair } from "./useRepair"

export function RepairDialogs({
  dialog,
  repair,
  onError,
  onClose,
}: {
  dialog: "delete" | "discard" | "conflict"
  repair: Repair
  onError: (error: unknown) => void
  onClose: () => void
}) {
  const file = repair.file!
  const isFolder = ownerOf(file).kind === "folder"
  if (dialog === "delete")
    return (
      <Dialog
        title={`Delete ${isFolder ? file : ownerOf(file).id.split("/").at(-1)}?`}
        confirm="Delete"
        danger
        onClose={onClose}
        onConfirm={repair.remove}
      >
        <p>
          This deletes <code>{file}</code> from the collection.
          {isFolder && " The requests of the folder stay."}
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
        onConfirm={repair.discard}
      >
        <p>
          <code>{file}</code> goes back to its saved version.
        </p>
      </Dialog>
    )
  return (
    <Dialog
      title="This file changed on disk"
      confirm="Keep my version"
      danger
      onClose={onClose}
      onConfirm={() => repair.save(true)}
      extra={{
        label: "Load the file",
        run: () => void repair.discard().catch(onError),
      }}
    >
      <p>
        Another app changed or deleted <code>{file}</code> after you opened it.
        Keeping your version replaces it. Loading the file discards your
        changes.
      </p>
    </Dialog>
  )
}
