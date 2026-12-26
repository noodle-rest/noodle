import type { Request } from "../../../src/schema"
import { requestTabContent } from "../../../src/ui/requestTabContent"
import { syncPathParamsWithUrl } from "../../../src/ui/urlParams"
import type { TabPrefs } from "../backend/noodle"
import { headersToRows, rowsToHeaders } from "../components/rows"
import { RowsEditor } from "../components/RowsEditor"
import { Tabs } from "../components/Tabs"
import { AuthTab } from "./AuthTab"
import { BodyTab } from "./BodyTab"
import { SettingsTab } from "./SettingsTab"

export const REQUEST_TABS = [
  "Headers",
  "Params",
  "Path",
  "Body",
  "Auth",
  "Settings",
] as const
export type RequestTab = (typeof REQUEST_TABS)[number]
/** The names of the tabs in the terminal app, which reopens them too. */
export const REQUEST_TAB_KINDS: Record<RequestTab, TabPrefs["requestTab"]> = {
  Headers: "headers",
  Params: "params",
  Path: "pathParams",
  Body: "body",
  Auth: "auth",
  Settings: "settings",
}
export const REQUEST_JUMPS: Record<RequestTab, string> = {
  Headers: "h",
  Params: "p",
  Path: "x",
  Body: "b",
  Auth: "a",
  Settings: "t",
}

export type Edit = (patch: Partial<Request>) => void

/** Marks a tab that holds something. */
const Filled = () => <i className="filled" role="img" aria-label="Not empty" />

export function RequestPane({
  hidden,
  request,
  saved,
  edit,
  tab,
  onTab,
  collectionTlsVerify,
  variables,
  dir,
  environment,
}: {
  /** The other pane fills the space of both. */
  hidden: boolean
  request: Request
  saved: Request
  edit: Edit
  tab: RequestTab
  onTab: (tab: RequestTab) => void
  collectionTlsVerify: boolean
  /** Names in the active environment, when they are known. */
  variables?: string[]
  dir: string
  environment?: string
}) {
  const enabled = (rows: { enabled: boolean }[]) =>
    rows.filter((row) => row.enabled).length || undefined
  const pathParams = syncPathParamsWithUrl(
    request.pathParams ?? [],
    request.url,
  )
  const content = requestTabContent(request)
  return (
    <section
      className="pane"
      data-pane="request"
      aria-label="Request"
      inert={hidden}
      tabIndex={-1}
    >
      <Tabs
        tabs={REQUEST_TABS}
        jumps={REQUEST_JUMPS}
        value={tab}
        onChange={onTab}
        badges={{
          Headers: enabled(Object.values(request.headers)),
          Params: enabled(request.params),
          Path: pathParams.length || undefined,
          Body: content.body && <Filled />,
          Auth: content.auth && <Filled />,
          Settings: content.settings && <Filled />,
        }}
      />
      {tab === "Headers" ? (
        <RowsEditor
          nouns="header"
          uniqueNames
          variables={variables}
          rows={headersToRows(request.headers)}
          onChange={(rows) => edit({ headers: rowsToHeaders(rows) })}
        />
      ) : tab === "Params" ? (
        <RowsEditor
          nouns="parameter"
          variables={variables}
          rows={request.params}
          onChange={(params) => edit({ params })}
        />
      ) : tab === "Path" ? (
        pathParams.length ? (
          <RowsEditor
            nouns="path parameter"
            fixedNames
            variables={variables}
            rows={pathParams}
            onChange={(rows) => edit({ pathParams: rows })}
          />
        ) : (
          <p className="empty">
            Add a part like :id to the URL to use a path parameter.
          </p>
        )
      ) : tab === "Body" ? (
        <BodyTab {...{ request, edit, variables, dir, environment }} />
      ) : tab === "Auth" ? (
        <AuthTab
          auth={request.auth ?? { type: "inherit" }}
          savedAuth={saved.auth ?? { type: "inherit" }}
          variables={variables}
          onChange={(auth) => edit({ auth })}
        />
      ) : (
        <SettingsTab
          request={request}
          edit={edit}
          collectionTlsVerify={collectionTlsVerify}
        />
      )}
    </section>
  )
}
