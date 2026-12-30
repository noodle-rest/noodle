import { ChevronDown, CircleAlert, Folder, FolderOpen } from "lucide-react"
import type { Method } from "../../../src/schema"
import type { GitChange } from "../../../src/git"
import type { TreeItem } from "../backend/noodle"
import { shortMethod } from "../components/Palette"
import { folderFile, rowsIn } from "../repair/files"
import { statusClass } from "../response/Status"
import { allRequests, folderPaths, placeOf } from "./tree"
import type { TreeDrag } from "./useTreeDrag"

const UNSAVED = (
  <span
    className="dot"
    role="img"
    aria-label="Unsaved changes"
    title="Unsaved changes"
  />
)

const CHANGES: Record<GitChange, string> = {
  changed: "Changed since the last commit",
  new: "Not in the last commit",
}

const BROKEN = (label: string) => (
  <span className="bad" role="img" aria-label={label} title={label}>
    <CircleAlert size={14} />
  </span>
)

/** How the last send ended; 0 is one without a response. */
const Last = ({ status }: { status: number }) => (
  <span
    className={`last ${status ? statusClass(status) : "s5"}`}
    role="img"
    aria-label={status ? `Last status ${status}` : "The last send failed"}
  >
    {status || "ERR"}
  </span>
)

export function RequestTree({
  items,
  path = "",
  depth = 0,
  ...tree
}: {
  items: TreeItem[]
  /** The folder that has them. */
  path?: string
  depth?: number
  /** The files that noodle cannot read, and the one that is open. */
  broken: string[]
  openFile: string | null
  onFile: (file: string) => void
  selectedId: string | null
  /** The open folder. */
  folderPath: string | null
  expanded: ReadonlySet<string>
  /** What a request opened in this session has that its file may not. */
  unsavedOf: (id: string) => { method: Method; dirty: boolean } | undefined
  isFolderDirty: (path: string) => boolean
  /** The status of the last send of a request, when the settings ask for it. */
  statusOf: (id: string) => number | undefined
  /** What Git says about each request, when the settings ask for it. */
  changes?: Record<string, GitChange>
  onChanges: (id: string) => void
  drag: TreeDrag | null
  onSelect: (id: string) => void
  onFolder: (path: string) => void
  onToggle: (path: string) => void
  onMenu: (at: { x: number; y: number }) => void
}) {
  const { selectedId, folderPath, expanded, unsavedOf, isFolderDirty } = tree
  const { onSelect, onFolder, onToggle, onMenu, drag } = tree
  const { broken, openFile, onFile, statusOf, changes, onChanges } = tree
  const dragClass = (item: TreeItem) => {
    if (drag?.from === placeOf(item)) return "dragged"
    if (drag?.mark?.place === placeOf(item)) return `drop-${drag.mark.side}`
  }
  return (
    <ul style={{ "--depth": depth } as React.CSSProperties}>
      {items.map((item) => {
        if (item.type === "request") {
          const unsaved = unsavedOf(item.id)
          const method = unsaved?.method ?? item.method
          const status = statusOf(item.id)
          const change = changes?.[item.id]
          return (
            <li key={item.id} className={dragClass(item)}>
              <button
                className="row"
                data-place={item.id}
                aria-current={item.id === selectedId}
                title={`${item.name}\n${item.id}`}
                onClick={() => onSelect(item.id)}
                onContextMenu={(event) => {
                  event.preventDefault()
                  // The actions work on the open request.
                  if (item.id !== selectedId) onSelect(item.id)
                  onMenu({ x: event.clientX, y: event.clientY })
                }}
              >
                <span className={`method ${method}`}>
                  {shortMethod(method)}
                </span>
                <span className="name">{item.name}</span>
                {unsaved?.dirty && UNSAVED}
                {status !== undefined && <Last status={status} />}
                {changes && (
                  // Always there, so that the statuses stay in one column.
                  <span
                    className={change === "new" ? "git new" : "git"}
                    {...(change && {
                      role: "img",
                      "aria-label": CHANGES[change],
                      title: CHANGES[change],
                      onClick: (event) => {
                        event.stopPropagation()
                        onChanges(item.id)
                      },
                    })}
                  >
                    {change && (change === "new" ? "A" : "M")}
                  </span>
                )}
              </button>
            </li>
          )
        }
        const open = expanded.has(item.path)
        const isCurrent =
          item.path === folderPath || folderFile(item.path) === openFile
        const isBroken = broken.includes(folderFile(item.path))
        return (
          <li key={item.path} className={dragClass(item)}>
            <button
              className="row folder"
              data-place={placeOf(item)}
              aria-current={isCurrent}
              aria-expanded={open}
              title={item.name}
              onClick={({ target, detail }) => {
                if ((target as Element).closest(".arrow"))
                  return onToggle(item.path)
                if (!isCurrent) onFolder(item.path)
                // The first click never hides its requests; the next ones do.
                // ↑ and ↓ click too, without a mouse (0), and only open its view.
                if (isCurrent || (detail && !open)) onToggle(item.path)
              }}
              onContextMenu={(event) => {
                event.preventDefault()
                // The actions work on the open folder.
                if (!isCurrent) onFolder(item.path)
                onMenu({ x: event.clientX, y: event.clientY })
              }}
            >
              <span className="arrow">
                <ChevronDown size={14} />
              </span>
              {open ? <FolderOpen /> : <Folder />}
              <span className="name">{item.name}</span>
              {/* Those in an expanded folder show it themselves. */}
              {(isFolderDirty(item.path) ||
                (!open &&
                  (folderPaths(item.children).some(isFolderDirty) ||
                    allRequests(item.children).some(
                      ({ id }) => unsavedOf(id)?.dirty,
                    )))) &&
                UNSAVED}
              {isBroken
                ? BROKEN("Its folder.yml has a problem")
                : !open &&
                  broken.some((file) => file.startsWith(`${item.path}/`)) &&
                  BROKEN("A file inside has a problem")}
            </button>
            {open && (
              <RequestTree
                {...tree}
                items={item.children}
                path={item.path}
                depth={depth + 1}
              />
            )}
          </li>
        )
      })}
      {rowsIn(broken, path).map((file) => (
        <li key={file}>
          <button
            className="row"
            aria-current={file === openFile}
            title={file}
            onClick={() => onFile(file)}
            onContextMenu={(event) => {
              event.preventDefault()
              if (file !== openFile) onFile(file)
              onMenu({ x: event.clientX, y: event.clientY })
            }}
          >
            {BROKEN("Has a problem")}
            <span className="name">{file.split("/").at(-1)}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}
