import { EnvironmentList } from "../environments/EnvironmentList"
import { RequestTree } from "../requests/RequestTree"
import { useTreeDrag } from "../requests/useTreeDrag"
import type { AppState } from "./useAppState"
import { isDirty } from "./useWorkspace"

export function Sidebar({ app }: { app: AppState }) {
  const {
    dir,
    collection,
    loadError,
    environments,
    inEditor,
    expanded,
    toggleFolder,
    folders,
    selectFolder,
    repair,
    selectFile,
    selectedId,
    select,
    keyOf,
    opened,
    setMenuAt,
    leave,
    sidebarHidden,
    ask,
  } = app
  const items = collection?.tree ?? []
  const { drag, label, onPointerDown } = useTreeDrag({
    items,
    expanded,
    onToggle: toggleFolder,
    onMove: app.moveItem,
  })
  return (
    <aside
      data-pane="sidebar"
      data-jump="s"
      tabIndex={-1}
      inert={sidebarHidden}
      onContextMenu={(event) => {
        // A row has a menu of its own.
        if (event.defaultPrevented || inEditor || !collection) return
        event.preventDefault()
        setMenuAt({ x: event.clientX, y: event.clientY, inRoot: true })
      }}
    >
      <nav
        aria-label={inEditor ? "Environments" : "Requests"}
        data-wraps={inEditor || undefined}
        className={drag ? "dragging" : undefined}
        onPointerDown={onPointerDown}
        onClick={({ target }) =>
          // Safari's engine does not do this, and the arrows start here.
          (target as Element).closest<HTMLElement>(".row")?.focus()
        }
      >
        {loadError && (
          <p className="error" role="alert">
            {loadError}
          </p>
        )}
        {dir && !collection && !loadError && (
          <p className="hint">Loading requests…</p>
        )}
        {inEditor ? (
          <EnvironmentList
            environments={environments}
            list={[
              ...(collection?.environments ?? []),
              ...environments.missing,
            ]}
            onSelect={(name, menuAt) =>
              leave(() => {
                environments.select(name)
                if (menuAt) setMenuAt(menuAt)
              })
            }
            onMenu={setMenuAt}
            onNew={() => ask("new-environment")}
          />
        ) : (
          <>
            {collection && !items.length && !collection.problems.length && (
              <p className="hint">No requests here yet.</p>
            )}
            <RequestTree
              items={items}
              drag={drag}
              selectedId={selectedId}
              folderPath={folders.path}
              broken={collection?.problems.map(({ file }) => file) ?? []}
              openFile={repair.file}
              onFile={selectFile}
              expanded={expanded}
              unsavedOf={(id) => {
                const open = opened[keyOf(id)]
                return (
                  open && { method: open.draft.method, dirty: isDirty(open) }
                )
              }}
              isFolderDirty={folders.isDirty}
              statusOf={app.statusOf}
              changes={app.gitChanges}
              onChanges={app.showChanges}
              onSelect={select}
              onFolder={selectFolder}
              onToggle={toggleFolder}
              onMenu={setMenuAt}
            />
          </>
        )}
      </nav>
      {drag && (
        <div className="drag-label" ref={label} aria-hidden>
          {drag.name}
        </div>
      )}
    </aside>
  )
}
