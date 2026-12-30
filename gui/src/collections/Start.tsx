import {
  FileDown,
  FolderDown,
  FolderOpen,
  FolderPlus,
  type LucideIcon,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"
import type { AppState } from "../app/useAppState"
import { onFileDrag } from "../backend/noodle"

/** What shows before there is a collection: the ways to get one. */
export function Start({ app }: { app: AppState }) {
  const { dialog, picker, inSettings, setDialog, chooseFolder } = app
  /** Nothing is open over the page. */
  const isFree = !dialog && !picker && !inSettings
  const [over, setOver] = useState(false)
  const rows = useRef<HTMLDivElement>(null)
  const openFolder = useRef(app.openFolder)
  openFolder.current = app.openFolder
  // The window of an import takes the files while it is open.
  useEffect(() => {
    if (!isFree) return
    return onFileDrag(({ over, path }) => {
      setOver(over)
      if (path) openFolder.current(path)
    })
  }, [isFree])
  useEffect(() => rows.current?.querySelector("button")?.focus(), [])

  if (over)
    return (
      <div className="drop" data-over>
        <div className="drop-text" role="status">
          <FolderDown size={32} strokeWidth={1.25} />
          <b>Drop it to open the folder</b>
          <small>A collection, or a folder to make one of</small>
        </div>
      </div>
    )
  const row = (
    Icon: LucideIcon,
    title: string,
    text: string,
    run: () => void,
  ) => (
    <button onClick={run}>
      <Icon size={18} strokeWidth={1.75} />
      <span>
        <b>{title}</b>
        <small>{text}</small>
      </span>
    </button>
  )
  return (
    <div className="welcome" ref={rows}>
      <h1>No collections yet</h1>
      <p>A collection is a folder with one YAML file for each request.</p>
      {row(
        FolderPlus,
        "New collection",
        "Creates a folder with an example request",
        () => app.newCollection(),
      )}
      {row(
        FolderOpen,
        "Open a folder",
        "Or drop it here: a collection, or a folder to make one of",
        chooseFolder,
      )}
      {row(
        FileDown,
        "Import a collection",
        "From OpenAPI, Swagger, Postman, or Insomnia",
        () => setDialog("import"),
      )}
    </div>
  )
}
