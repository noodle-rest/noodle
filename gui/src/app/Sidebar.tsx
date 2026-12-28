import { EnvironmentList } from "../environments/EnvironmentList"
import { RequestTree } from "../requests/RequestTree"
import { SettingsList } from "../settings/SettingsList"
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
    selectedId,
    select,
    keyOf,
    opened,
    setMenuAt,
    leave,
    sidebarHidden,
    ask,
    settings,
    preferences,
    inSettings,
  } = app
  return (
    <aside
      data-pane="sidebar"
      data-jump="s"
      tabIndex={-1}
      inert={sidebarHidden}
    >
      <nav
        aria-label={
          inSettings ? "Settings" : inEditor ? "Environments" : "Requests"
        }
        data-wraps={inEditor || undefined}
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
        {!dir && !inSettings && (
          <p className="hint">
            No collections yet. Run <code>noodle collection create</code>, or
            add one in the settings, under Collections.
          </p>
        )}
        {dir && !collection && !loadError && (
          <p className="hint">Loading requests…</p>
        )}
        {preferences.page ? (
          <SettingsList
            page={preferences.page}
            collection={
              collection
                ? (settings.collections.find(({ path }) => path === dir)
                    ?.name ?? dir)
                : undefined
            }
            onSelect={preferences.open}
          />
        ) : inEditor ? (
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
            {collection && !collection.tree.length && (
              <p className="hint">No requests here yet.</p>
            )}
            <RequestTree
              items={collection?.tree ?? []}
              selectedId={selectedId}
              folderPath={folders.path}
              expanded={expanded}
              unsavedOf={(id) => {
                const open = opened[keyOf(id)]
                return (
                  open && { method: open.draft.method, dirty: isDirty(open) }
                )
              }}
              isFolderDirty={folders.isDirty}
              onSelect={select}
              onFolder={selectFolder}
              onToggle={toggleFolder}
              onMenu={setMenuAt}
            />
          </>
        )}
      </nav>
    </aside>
  )
}
