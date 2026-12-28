import { useState } from "react"
import type { Request } from "../../../src/schema"
import type { OpenRequest } from "../backend/noodle"
import { Choice, Select } from "../components/controls"
import { Dialog, NameField } from "../components/Dialog"
import { AddressField } from "./UrlField"

export type RequestDialog =
  | "new-request"
  | "new-folder"
  | "edit"
  | "duplicate"
  | "delete"
  | "discard"
  | "conflict"

type Values = Record<string, string>

/** The request comes from a URL, or from a cURL command under `curl`. */
function NewRequestFields({ variables }: { variables?: string[] }) {
  const [from, setFrom] = useState<"url" | "curl">("url")
  // Stays while the other one shows.
  const [curl, setCurl] = useState("")
  return (
    <>
      <div className="form-row">
        <span id="request-from-label">From</span>
        <Choice
          id="request-from"
          options={[
            { id: "url", label: "URL" },
            { id: "curl", label: "cURL" },
          ]}
          value={from}
          onChange={setFrom}
        />
      </div>
      <NameField />
      <div hidden={from === "curl"}>
        <AddressField variables={variables} />
      </div>
      {from === "curl" && (
        <label className="form-row">
          <span>cURL</span>
          <textarea
            className="field mono"
            name="curl"
            placeholder="curl https://api.example.com"
            spellCheck={false}
            required
            autoFocus
            value={curl}
            onChange={({ target }) => setCurl(target.value)}
          />
        </label>
      )}
    </>
  )
}

export function RequestDialogs<Open extends OpenRequest & { draft: Request }>({
  dialog,
  open,
  folders,
  folder,
  variables,
  onCreate,
  onCreateFolder,
  onEdit,
  onRemove,
  onDiscard,
  onOverwrite,
  onError,
  onClose,
}: {
  dialog: RequestDialog
  /** The request that the dialog is about, unless it makes something new. */
  open?: Open
  folders: string[]
  /** The one that the forms start with. */
  folder: string
  variables?: string[]
  onCreate: (values: Values, source?: Request) => Promise<void>
  onCreateFolder: (name: string, parent: string) => Promise<void>
  onEdit: (values: Values, before: Open) => Promise<void>
  onRemove: () => Promise<void>
  onDiscard: () => Promise<void>
  onOverwrite: () => Promise<void>
  onError: (error: unknown) => void
  onClose: () => void
}) {
  const folderField = (name: string) => (
    <label>
      <span>Folder</span>
      <Select
        name={name}
        defaultValue={folder}
        options={[
          { id: "", label: "Collection root" },
          ...folders.map((path) => ({ id: path, label: path })),
        ]}
      />
    </label>
  )
  const requestFields = (request?: Request) => (
    <>
      <NameField value={request?.name} />
      <AddressField request={request} variables={variables} />
      {folderField("folder")}
    </>
  )
  if (dialog === "new-request")
    return (
      <Dialog
        title="New request"
        confirm="Create"
        onClose={onClose}
        onConfirm={(values) => onCreate(values)}
      >
        <NewRequestFields variables={variables} />
        {folderField("folder")}
      </Dialog>
    )
  if (dialog === "new-folder")
    return (
      <Dialog
        title="New folder"
        confirm="Create"
        onClose={onClose}
        onConfirm={({ name, parent }) => onCreateFolder(name!, parent!)}
      >
        <NameField />
        {folderField("parent")}
      </Dialog>
    )
  if (!open) return null
  const { request, draft } = open
  if (dialog === "edit")
    return (
      <Dialog
        title="Edit request"
        confirm="Save"
        onClose={onClose}
        onConfirm={(values) => onEdit(values, open)}
      >
        {requestFields(draft)}
      </Dialog>
    )
  if (dialog === "duplicate")
    return (
      <Dialog
        title="Duplicate request"
        confirm="Duplicate"
        onClose={onClose}
        onConfirm={(values) => onCreate(values, draft)}
      >
        <NameField value={`${request.name} copy`} />
      </Dialog>
    )
  if (dialog === "delete")
    return (
      <Dialog
        title={`Delete ${request.name}?`}
        confirm="Delete"
        danger
        onClose={onClose}
        onConfirm={onRemove}
      >
        <p>
          This deletes <code>{request.id}.yml</code> from the collection.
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
        <p>{request.name} goes back to its saved version.</p>
      </Dialog>
    )
  return (
    <Dialog
      title="This request changed on disk"
      confirm="Keep my version"
      danger
      onClose={onClose}
      onConfirm={onOverwrite}
      extra={{
        label: "Load the file",
        // It may still be running, so only the changes go.
        run: () => void onDiscard().catch(onError),
      }}
    >
      <p>
        Another app changed or deleted it after you opened it. Keeping your
        version replaces the file. Loading the file discards your changes.
      </p>
    </Dialog>
  )
}
