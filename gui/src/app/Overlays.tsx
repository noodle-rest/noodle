import { Dialog } from "../components/Dialog"
import { Menu } from "../components/Menu"
import { Palette } from "../components/Palette"
import { MakeCollection, NewCollection } from "../collections/CollectionDialogs"
import { DefineVariable } from "../environments/DefineVariable"
import { EnvironmentDialogs } from "../environments/EnvironmentDialogs"
import { FolderDialogs } from "../folders/FolderDialogs"
import { RepairDialogs } from "../repair/RepairDialogs"
import { CodeGenerator } from "../requests/CodeGenerator"
import { RequestDialogs } from "../requests/RequestDialogs"
import { allRequests, folderPaths, parentPath } from "../requests/tree"
import { CheckMenu } from "../response/CheckMenu"
import { ExportDialog } from "../transfer/ExportDialog"
import { ImportDialog } from "../transfer/ImportDialog"
import { SettingsWindow } from "../settings/SettingsWindow"
import { openActions, rootActions } from "./actions"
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
    folder,
    folders,
    removeFolder,
    selectedId,
    current,
    variables,
    save,
    create,
    editRequest,
    discard,
    remove,
    unsaved,
    discardAll,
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
      {/* First, because the others open over it. */}
      {app.inSettings && <SettingsWindow app={app} />}
      {picker && (
        <Palette
          key={picker}
          {...appPickers(app)[picker]()}
          onClose={() => setPicker(null)}
        />
      )}

      {app.defining && (
        <DefineVariable
          {...app.defining}
          environments={collection!.environments}
          active={environment!}
          onSave={environments.define}
          onClose={() => app.setDefining(undefined)}
        />
      )}
      {app.checkMenu && (
        <CheckMenu
          {...app.checkMenu}
          onCheck={app.addCheck}
          onCapture={() => app.addCapture(app.checkMenu!.value)}
          onFilter={() => app.filterBy(app.checkMenu!.value)}
          onClose={() => app.setCheckMenu(undefined)}
        />
      )}
      {menuAt && (
        <Menu
          x={menuAt.x}
          y={menuAt.y}
          label={`${menuAt.inRoot ? "Collection" : inEditor ? "Environment" : app.repair.file !== null ? "File" : folders.path !== null ? "Folder" : "Request"} actions`}
          items={(menuAt.inRoot ? rootActions : openActions)(app).map(
            ({ label, icon, dialog, run, off, line, action }) => ({
              label,
              icon,
              off,
              line,
              shortcut: action && keyFor(action),
              run: run ?? (() => ask(dialog!)),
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
          folder={
            app.inRoot
              ? ""
              : (folders.path ??
                parentPath(selectedId ?? app.repair.file ?? ""))
          }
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
      {folder &&
        (dialog === "delete" ||
          dialog === "discard" ||
          dialog === "conflict") && (
          <FolderDialogs
            key={`folder ${dialog}`}
            dialog={dialog}
            open={folder}
            requests={
              allRequests(collection?.tree ?? []).filter(({ id }) =>
                id.startsWith(`${folder.folder.path}/`),
              ).length
            }
            onRemove={removeFolder}
            onDiscard={folders.discard}
            onOverwrite={() => folders.save(true)}
            onError={(error) =>
              setNotice({ text: message(error), error: true })
            }
            onClose={close}
          />
        )}
      {!inEditor &&
        app.repair.current &&
        (dialog === "delete" ||
          dialog === "discard" ||
          dialog === "conflict") && (
          <RepairDialogs
            key={`file ${dialog}`}
            dialog={dialog}
            repair={app.repair}
            onError={(error) =>
              setNotice({ text: message(error), error: true })
            }
            onClose={close}
          />
        )}
      {dialog === "new-collection" && (
        <NewCollection
          name={app.newName}
          folder={
            dir
              ? app
                  .fromHome(dir.replace(/[/\\][^/\\]+$/, ""))
                  .replace(/^~/, "@")
              : "@/"
          }
          onCreate={app.createCollection}
          onClose={close}
        />
      )}
      {dialog === "make-collection" && (
        <MakeCollection
          found={app.foundFolder!}
          fromHome={app.fromHome}
          onMake={app.makeCollection}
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
      {dialog === "import" && (
        <ImportDialog
          dir={dir}
          onImport={async (plan) => {
            const path = await app.writeImport(plan)
            app.switchCollection({ path, name: path.split(/[/\\]/).at(-1)! })
          }}
          onClose={close}
        />
      )}
      {dialog === "export" && (
        <ExportDialog
          dir={dir}
          name={app.collectionName}
          unsaved={app.losesChanges}
          onExported={(path) =>
            setNotice({ text: `Exported to ${app.fromHome(path)}` })
          }
          onClose={close}
        />
      )}
      {dialog === "leave-yaml" && (
        <Dialog
          title="Leave the YAML with a problem?"
          confirm="Discard"
          danger
          onClose={close}
          onConfirm={() => app.showYaml(false)}
        >
          <p>{app.yaml.problem}</p>
          <p>The form shows the last version without a problem.</p>
        </Dialog>
      )}
      {(dialog === "discard-all" ||
        dialog === "quit" ||
        dialog === "update" ||
        dialog === "switch") && (
        <UnsavedDialogs
          key={dialog}
          dialog={dialog}
          unsaved={unsaved}
          environments={environments.unsaved}
          settings={app.unsavedSettings}
          nextCollection={nextCollection.name}
          onDiscardAll={discardAll}
          onUpdate={() => void app.update.install()}
          onSwitch={() => {
            discardAll()
            environments.revert()
            setDir(nextCollection.path)
          }}
          onClose={close}
        />
      )}
    </>
  )
}
