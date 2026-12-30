import { CodeXml, Send } from "lucide-react"
import { CancelIcon } from "../components/CancelIcon"
import type { TabPrefs } from "../backend/noodle"
import { EnvironmentEditor } from "../environments/EnvironmentEditor"
import { Start } from "../collections/Start"
import { FolderPane } from "../folders/FolderPane"
import { RepairPane } from "../repair/RepairPane"
import { RequestPane } from "../requests/RequestPane"
import { inheritedAuth } from "../requests/tree"
import { UrlField } from "../requests/UrlField"
import { ResponsePane } from "../response/ResponsePane"
import { RunnerPane } from "../runner/RunnerPane"
import { CollectionPane } from "../settings/CollectionPane"
import { Split } from "./Split"
import type { AppState } from "./useAppState"

/** The open request with its response, or the open folder or environment. */
export function Content({ app }: { app: AppState }) {
  const {
    settings,
    dir,
    collection,
    environment,
    environments,
    environmentColor,
    inEditor,
    selectedId,
    key,
    openError,
    current,
    folder,
    folders,
    variables,
    openTab,
    openJar,
    folderBusy,
    openActivity,
    entry,
    setEntry,
    edit,
    send,
    cancel,
    setDialog,
    setPicker,
    openVariable,
    full,
    showOnly,
    requestTabs,
    requestTab,
    openRequestTab,
    responseTab,
    responseActions,
    keyFor,
    withKey,
    busy,
    requestIds,
    yaml,
    docs,
    changes,
  } = app
  const inheritsAt = (id: string) => ({
    from: inheritedAuth(collection?.auths ?? {}, id),
    onOpen: app.openAuth,
  })
  return (
    <>
      {" "}
      {!dir ? (
        <Start app={app} />
      ) : inEditor ? (
        <EnvironmentEditor environments={environments} />
      ) : app.inRunner ? (
        <RunnerPane app={app} />
      ) : app.inCollection ? (
        <CollectionPane app={app} />
      ) : app.repair.file !== null ? (
        <RepairPane app={app} />
      ) : folder ? (
        <FolderPane
          key={folder.folder.path}
          {...{ folders, dir, variables, requestIds, yaml, docs }}
          inherits={inheritsAt(folder.folder.path)}
          token={app.token}
          onOpenInEditor={(path) => app.openInEditor({ dir, path })}
          activity={{
            dir,
            environment,
            tree: collection?.tree ?? [],
            busy: folderBusy,
            onOpen: openActivity,
            onResults: app.setHasActivity,
            onExport: app.exportActivity,
            exportLabel: withKey("Export as CSV", "activity_export"),
          }}
        />
      ) : current ? (
        <>
          <UrlField
            key={key}
            request={current.draft}
            edit={edit}
            variables={variables}
            locked={!!yaml.problem}
          >
            <button
              className="icon-button"
              aria-label="Generate code"
              title="Generate code"
              disabled={!!yaml.problem}
              onClick={() => setDialog("code")}
            >
              <CodeXml />
            </button>
            <button
              className="outline keyed send"
              aria-label={busy ? "Cancel" : "Send"}
              title={
                app.runner.running && !busy
                  ? app.waitForRun
                  : withKey(busy ? "Cancel" : "Send", "request_send")
              }
              disabled={app.runner.running && !busy}
              onClick={() => (busy ? cancel() : void send())}
            >
              {busy ? <CancelIcon /> : <Send size={14} />}
              <kbd>{keyFor("request_send")}</kbd>
            </button>
          </UrlField>
          <Split layout={settings.layout} full={full} onFull={showOnly}>
            <RequestPane
              key={`request ${key}`}
              hidden={full === "response"}
              request={current.draft}
              saved={current.request}
              edit={edit}
              yaml={yaml}
              docs={docs}
              changes={changes}
              dir={dir}
              environment={environment}
              variables={variables}
              tabs={requestTabs}
              tab={requestTab}
              onTab={openRequestTab}
              response={current.result?.response}
              requestIds={requestIds}
              inherits={inheritsAt(selectedId!)}
              token={app.token}
              order={{
                before: app.script.before,
                name: current.draft.name,
                onOpen: app.openScript,
              }}
              onOpenInEditor={(path) => app.openInEditor({ dir, path })}
              collectionTlsVerify={collection?.tlsVerify ?? true}
            />
            <ResponsePane
              key={`response ${key}`}
              hidden={full === "request"}
              dir={dir}
              id={selectedId!}
              result={current.result}
              failure={current.failure}
              sentIn={current.sentIn}
              sending={current.sending}
              tab={responseTab}
              responseActions={responseActions}
              environment={environment}
              environmentColor={environmentColor}
              keyFor={keyFor}
              onTab={(tab) =>
                openTab(selectedId!, {
                  responseTab: tab.toLowerCase() as TabPrefs["responseTab"],
                })
              }
              onSend={() => void send()}
              onEnvironment={() => setPicker("environments")}
              onVariable={(name) => void openVariable(name)}
              onFix={app.fixFile}
              onOpenJar={openJar}
              entry={entry}
              onEntry={setEntry}
              picked={app.picked}
              onPick={app.setPicked}
              onValue={app.tellValue}
              onExportEntry={app.exportEntry}
            />
          </Split>
        </>
      ) : folders.path !== null ? (
        folders.error ? (
          <p className="error" role="alert">
            {folders.error}
          </p>
        ) : (
          <p className="empty">Loading…</p>
        )
      ) : openError ? (
        <p className="error" role="alert">
          {openError}
        </p>
      ) : (
        <p className="empty">
          {selectedId ? "Loading…" : "Select a request, or create one."}
        </p>
      )}
    </>
  )
}
