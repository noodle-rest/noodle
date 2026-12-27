import { CodeXml } from "lucide-react"
import { useMemo } from "react"
import type { TabPrefs } from "../backend/noodle"
import { EnvironmentEditor } from "../environments/EnvironmentEditor"
import { RequestPane } from "../requests/RequestPane"
import { allRequests } from "../requests/tree"
import { UrlField } from "../requests/UrlField"
import { ResponsePane } from "../response/ResponsePane"
import { Split } from "./Split"
import type { AppState } from "./useAppState"

/** The open request with its response, or the open environment. */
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
    variables,
    openTab,
    edit,
    send,
    cancel,
    setDialog,
    setPicker,
    full,
    showOnly,
    requestTabs,
    requestTab,
    openRequestTab,
    responseTab,
    responseActions,
    keyFor,
    busy,
  } = app
  const tree = collection?.tree
  const requestIds = useMemo(
    () => allRequests(tree ?? []).map(({ id }) => id),
    [tree],
  )
  return (
    <>
      {" "}
      {inEditor ? (
        <EnvironmentEditor environments={environments} />
      ) : current ? (
        <>
          <UrlField
            key={key}
            request={current.draft}
            edit={edit}
            variables={variables}
          >
            <button
              className="icon-button"
              aria-label="Generate code"
              title="Generate code"
              onClick={() => setDialog("code")}
            >
              <CodeXml />
            </button>
            <button
              className={busy ? "send" : "send primary"}
              aria-label={busy ? "Cancel" : "Send"}
              onClick={() => (busy ? cancel() : void send())}
            >
              {busy ? "Cancel" : "Send"}
              {keyFor("request_send") && <kbd>{keyFor("request_send")}</kbd>}
            </button>
          </UrlField>
          <Split layout={settings.layout} full={full} onFull={showOnly}>
            <RequestPane
              key={`request ${key}`}
              hidden={full === "response"}
              request={current.draft}
              saved={current.request}
              edit={edit}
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
              sending={current.sending}
              tab={responseTab}
              responseActions={responseActions}
              environmentColor={environmentColor}
              onTab={(tab) =>
                openTab(selectedId!, {
                  responseTab: tab.toLowerCase() as TabPrefs["responseTab"],
                })
              }
              onSend={() => void send()}
              onEnvironment={() => setPicker("environments")}
            />
          </Split>
        </>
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
