import { CodeXml, Send } from "lucide-react"
import type { TabPrefs } from "../backend/noodle"
import { EnvironmentEditor } from "../environments/EnvironmentEditor"
import { FolderPane } from "../folders/FolderPane"
import { RequestPane } from "../requests/RequestPane"
import { UrlField } from "../requests/UrlField"
import { ResponsePane } from "../response/ResponsePane"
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
  } = app
  return (
    <>
      {" "}
      {inEditor ? (
        <EnvironmentEditor environments={environments} />
      ) : app.inCollection ? (
        <CollectionPane app={app} />
      ) : folder ? (
        <FolderPane
          key={folder.folder.path}
          {...{ folders, dir, variables, requestIds, yaml, docs }}
          activity={{
            dir,
            environment,
            tree: collection?.tree ?? [],
            busy: folderBusy,
            onOpen: openActivity,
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
              title={withKey(busy ? "Cancel" : "Send", "request_send")}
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
              dir={dir}
              environment={environment}
              variables={variables}
              tabs={requestTabs}
              tab={requestTab}
              onTab={openRequestTab}
              response={current.result?.response}
              requestIds={requestIds}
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
              onOpenJar={openJar}
              entry={entry}
              onEntry={setEntry}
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

/** A ring that turns while the request runs, around an X that says what a click does. */
function CancelIcon() {
  return (
    <svg
      className="lucide"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      aria-hidden
    >
      <path className="ring" d="M21 12a9 9 0 1 1-6.219-8.56" />
      <path d="m14.5 9.5-5 5m0-5 5 5" />
    </svg>
  )
}
