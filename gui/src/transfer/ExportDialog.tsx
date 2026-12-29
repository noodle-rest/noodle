import { useEffect, useState } from "react"
import { call } from "../backend/noodle"
import { Choice } from "../components/controls"
import { Dialog } from "../components/Dialog"
import { PathInput } from "../editor/PathInput"

type Format = "openapi" | "postman"

const REVIEW: Record<Format, string> = {
  openapi:
    "Keeps literal values as examples, but no scripts or tests. Review it before you share it.",
  postman:
    "Keeps literal values and full paths of local files. Review it before you share it.",
}

export function ExportDialog({
  dir,
  name,
  unsaved,
  onExported,
  onClose,
}: {
  dir: string
  name: string
  /** The export would miss these changes. */
  unsaved: boolean
  onExported: (path: string) => void
  onClose: () => void
}) {
  const [format, setFormat] = useState<Format>("openapi")
  const [folder, setFolder] = useState("@/Downloads")
  const [creates, setCreates] = useState("")
  useEffect(() => {
    let current = true
    call("exportTarget", { dir, format, folder }).then(
      (target) => current && setCreates(`Creates ${target}`),
      (error: Error) => current && setCreates(error.message),
    )
    return () => {
      current = false
    }
  }, [dir, format, folder])
  return (
    <Dialog
      title={`Export ${name}`}
      confirm="Export"
      onClose={onClose}
      onConfirm={async () => {
        if (unsaved) throw new Error("Save all changes before exporting")
        const { path } = await call("exportCollection", { dir, format, folder })
        onExported(path)
      }}
    >
      <div className="form-row">
        <span id="export-format-label">Format</span>
        <Choice
          id="export-format"
          options={[
            { id: "openapi", label: "OpenAPI" },
            { id: "postman", label: "Postman" },
          ]}
          value={format}
          onChange={setFormat}
        />
      </div>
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
          <small>{creates}</small>
          <small className="review">{REVIEW[format]}</small>
        </div>
      </div>
    </Dialog>
  )
}
