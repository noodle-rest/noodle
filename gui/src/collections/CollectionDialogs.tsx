import { useState } from "react"
import { Dialog, NameField } from "../components/Dialog"
import { PathInput } from "../editor/PathInput"
import type { FoundFolder } from "../backend/noodle"
import { allRequests, folderPaths } from "../requests/tree"
import { Rows } from "../transfer/ImportDialog"
import { importRows } from "../transfer/importRows"

const count = (number: number, noun: string) =>
  `${number} ${noun}${number === 1 ? "" : "s"}`

/** Asks for the name of a new collection and where it goes. */
export function NewCollection({
  name: initial,
  folder: start,
  onCreate,
  onClose,
}: {
  name: string
  folder: string
  onCreate: (name: string, folder: string) => Promise<void>
  onClose: () => void
}) {
  const [name, setName] = useState(initial)
  const [folder, setFolder] = useState(start)
  const parent = folder.trim().replace(/^@(?=\/|$)/, "~")
  return (
    <Dialog
      title="New collection"
      confirm="Create"
      onClose={onClose}
      onConfirm={() => onCreate(name, folder)}
    >
      <NameField value={initial} onChange={setName} />
      <div className="form-row">
        <span>Folder</span>
        <div>
          <div className="field">
            <PathInput
              setting="folder"
              label="Folder"
              value={folder}
              onChange={setFolder}
            />
          </div>
          {name.trim() && parent && (
            <small>
              Creates {parent.replace(/[/\\]$/, "")}/{name.trim()}
            </small>
          )}
        </div>
      </div>
    </Dialog>
  )
}

/** Shows what is in a folder that is not a collection yet. */
export function MakeCollection({
  found: { path, preview },
  fromHome,
  onMake,
  onClose,
}: {
  found: FoundFolder
  fromHome: (path: string) => string
  onMake: (path: string) => Promise<void>
  onClose: () => void
}) {
  const { tree, others } = preview
  const requests = allRequests(tree).length
  const folders = folderPaths(tree).length
  return (
    <Dialog
      title="Make this folder a collection?"
      confirm="Make collection"
      onClose={onClose}
      onConfirm={() => onMake(path)}
    >
      <p className="path mono">{fromHome(path)}</p>
      <p>
        {requests
          ? `It has ${count(requests, "request")}${folders ? ` in ${count(folders, "folder")}` : ""}. `
          : "It has no requests yet. "}
        {others > 0 &&
          `${count(others, "other YAML file")} will show as a problem. `}
        Noodle adds <code>settings.yml</code>, <code>.environments</code>, and{" "}
        <code>.gitignore</code> to it.
      </p>
      {tree.length > 0 && (
        <div className="found scroll" tabIndex={0} aria-label="What is inside">
          <Rows rows={importRows(tree, []).rows} />
        </div>
      )}
    </Dialog>
  )
}
