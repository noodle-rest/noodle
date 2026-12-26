import { ChevronDown, Folder, FolderOpen } from "lucide-react"
import type { Method } from "../../../src/schema"
import type { TreeItem } from "../backend/noodle"
import { shortMethod } from "../components/Palette"
import { allRequests } from "./tree"

const UNSAVED = (
  <span
    className="dot"
    role="img"
    aria-label="Unsaved changes"
    title="Unsaved changes"
  />
)

export function RequestTree({
  items,
  depth = 0,
  ...tree
}: {
  items: TreeItem[]
  depth?: number
  selectedId: string | null
  expanded: ReadonlySet<string>
  /** What a request opened in this session has that its file may not. */
  unsavedOf: (id: string) => { method: Method; dirty: boolean } | undefined
  onSelect: (id: string) => void
  onToggle: (path: string) => void
  onMenu: (at: { x: number; y: number }) => void
}) {
  const { selectedId, expanded, unsavedOf, onSelect, onToggle, onMenu } = tree
  return (
    <ul style={{ "--depth": depth } as React.CSSProperties}>
      {items.map((item) => {
        if (item.type === "request") {
          const unsaved = unsavedOf(item.id)
          const method = unsaved?.method ?? item.method
          return (
            <li key={item.id}>
              <button
                className="row"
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
              </button>
            </li>
          )
        }
        const open = expanded.has(item.path)
        return (
          <li key={item.path}>
            <button
              className="row folder"
              aria-expanded={open}
              title={item.name}
              onClick={() => onToggle(item.path)}
            >
              <ChevronDown size={14} />
              {open ? <FolderOpen /> : <Folder />}
              <span className="name">{item.name}</span>
              {/* Those of an open folder show it themselves. */}
              {!open &&
                allRequests(item.children).some(
                  ({ id }) => unsavedOf(id)?.dirty,
                ) &&
                UNSAVED}
            </button>
            {open && (
              <RequestTree {...tree} items={item.children} depth={depth + 1} />
            )}
          </li>
        )
      })}
    </ul>
  )
}
