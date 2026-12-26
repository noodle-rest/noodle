import { CodeXml } from "lucide-react"
import type { TabPrefs } from "../backend/noodle"
import { EnvironmentEditor } from "../environments/EnvironmentEditor"
import { REQUEST_TAB_KINDS, RequestPane } from "../requests/RequestPane"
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
    requestTab,
    responseTab,
    keyFor,
    busy,
  } = app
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
            {busy ? (
              <button className="send" onClick={cancel}>
                Cancel
              </button>
            ) : (
              <button
                className="send primary"
                aria-label="Send"
                onClick={() => void send()}
              >
                Send
                {keyFor("request_send") && <kbd>{keyFor("request_send")}</kbd>}
              </button>
            )}
          </UrlField>
          <Split layout={settings.layout} full={full}>
            <RequestPane
              key={`request ${key}`}
              hidden={full === "response"}
              request={current.draft}
              saved={current.request}
              edit={edit}
              dir={dir}
              environment={environment}
              variables={variables}
              tab={requestTab}
              onTab={(tab) =>
                openTab(selectedId!, { requestTab: REQUEST_TAB_KINDS[tab] })
              }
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
