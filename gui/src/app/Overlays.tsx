import { Menu } from "../components/Menu"
import { Palette } from "../components/Palette"
import { EnvironmentDialogs } from "../environments/EnvironmentDialogs"
import { CodeGenerator } from "../requests/CodeGenerator"
import { RequestDialogs } from "../requests/RequestDialogs"
import { folderPaths, parentPath } from "../requests/tree"
import { openActions } from "./actions"
import { appPickers } from "./pickers"
import { Shortcuts } from "./Shortcuts"
import { UnsavedDialogs } from "./UnsavedDialogs"
import { message } from "./useWorkspace"
import type { AppState } from "./useAppState"

/** The palette, menu, and dialogs over the window. */
export function Overlays({ app }: { app: AppState }) {
  const {
    dir,
    setDir,
    collection,
    environment,
    environments,
    inEditor,
    createFolder,
    selectedId,
    current,
    variables,
    save,
    create,
    editRequest,
    discard,
    remove,
    unsaved,
    discardRequests,
    setNotice,
    dialog,
    close,
    picker,
    setPicker,
    menuAt,
    setMenuAt,
    editing,
    keys,
    keyFor,
    leaving,
    nextCollection,
    ask,
  } = app
  return (
    <>
      {picker && (
        <Palette
          key={picker}
          {...appPickers(app)[picker]()}
          onClose={() => setPicker(null)}
        />
      )}

      {menuAt && (
        <Menu
          {...menuAt}
          label={inEditor ? "Environment actions" : "Request actions"}
          items={openActions(app).map(
            ({ label, icon, dialog, off, action }) => ({
              label,
              icon,
              off,
              shortcut: action && keyFor(action),
              run: () => ask(dialog),
            }),
          )}
          onClose={() => setMenuAt(null)}
        />
      )}
      {dialog === "shortcuts" && <Shortcuts keys={keys} onClose={close} />}
      {inEditor &&
        (dialog === "new-environment" ||
          dialog === "duplicate" ||
          dialog === "delete" ||
          dialog === "discard" ||
          dialog === "conflict" ||
          dialog === "leave") && (
          <EnvironmentDialogs
            // One can follow another.
            key={dialog}
            environments={environments}
            dialog={dialog}
            onLeave={() => leaving.current()}
            onClose={close}
          />
        )}
      {(dialog === "new-request" ||
        dialog === "new-folder" ||
        dialog === "edit" ||
        dialog === "duplicate" ||
        dialog === "delete" ||
        dialog === "discard" ||
        dialog === "conflict") && (
        <RequestDialogs
          // One can follow another; an environment has some of the same ones.
          key={`request ${dialog}`}
          dialog={dialog}
          open={dialog === "edit" ? current && editing.current : current}
          folders={folderPaths(collection?.tree ?? [])}
          folder={selectedId ? parentPath(selectedId) : ""}
          variables={variables}
          onCreate={create}
          onCreateFolder={createFolder}
          onEdit={editRequest}
          onRemove={remove}
          onDiscard={discard}
          onOverwrite={() => save(true)}
          onError={(error) => setNotice({ text: message(error), error: true })}
          onClose={close}
        />
      )}
      {current && dialog === "code" && (
        <CodeGenerator
          dir={dir}
          request={current.draft}
          environment={environment}
          onClose={close}
        />
      )}
      {(dialog === "discard-all" ||
        dialog === "quit" ||
        dialog === "switch") && (
        <UnsavedDialogs
          key={dialog}
          dialog={dialog}
          requests={unsaved.map(([target, { request }]) => ({
            key: target,
            name: request.name,
          }))}
          environments={environments.unsaved}
          nextCollection={nextCollection.name}
          onDiscardRequests={discardRequests}
          onSwitch={() => {
            discardRequests()
            environments.revert()
            setDir(nextCollection.path)
          }}
          onClose={close}
        />
      )}
    </>
  )
}
