import {
  CircleCheck,
  FileInput,
  FileOutput,
  FlaskConical,
  Variable,
} from "lucide-react"
import type { Request } from "../../../src/schema"
import { scriptPhase } from "../../../src/scriptAuthoring"
import { requestTabContent } from "../../../src/ui/requestTabContent"
import { syncPathParamsWithUrl } from "../../../src/ui/urlParams"
import type { SendResult, TabPrefs } from "../backend/noodle"
import { headersToRows, rowsToHeaders } from "../components/rows"
import { RowsEditor } from "../components/RowsEditor"
import { Filled, Tabs } from "../components/Tabs"
import {
  paneMenu,
  type ChangesView,
  type DocumentationView,
} from "../editor/paneMenu"
import { YamlEditor, type YamlView } from "../editor/YamlEditor"
import { AuthTab, type Inherits } from "./AuthTab"
import { BodyTab } from "./BodyTab"
import { AssertTab, CaptureTab } from "./CheckTabs"
import { Changes } from "./Changes"
import { DocumentationTab } from "./DocumentationTab"
import { ScriptTab } from "./ScriptTab"
import type { Order } from "./ScriptOrder"
import type { Token } from "./useToken"
import { SettingsTab } from "./SettingsTab"

export const REQUEST_TABS = [
  "Headers",
  "Params",
  "Path",
  "Body",
  "Auth",
  "Assert",
  "Capture",
  "Pre Script",
  "Post Script",
  "Tests",
  "Documentation",
  "Settings",
] as const
export type RequestTab = (typeof REQUEST_TABS)[number]
/** These show only when they hold something, or once the menu opened them. */
const OPTIONAL_TABS = [
  ["Assert", CircleCheck],
  ["Capture", Variable],
  ["Pre Script", FileInput],
  ["Post Script", FileOutput],
  ["Tests", FlaskConical],
] as const
/** The names of the tabs in the terminal app, which reopens them too. */
export const REQUEST_TAB_KINDS: Record<RequestTab, TabPrefs["requestTab"]> = {
  Headers: "headers",
  Params: "params",
  Path: "pathParams",
  Body: "body",
  Auth: "auth",
  Assert: "assertions",
  Capture: "captures",
  "Pre Script": "preScript",
  "Post Script": "postScript",
  Tests: "tests",
  Documentation: "documentation",
  Settings: "settings",
}
export const REQUEST_JUMPS: Record<RequestTab, string> = {
  Headers: "h",
  Params: "p",
  Path: "x",
  Body: "b",
  Auth: "a",
  Assert: "v",
  Capture: "c",
  "Pre Script": "d",
  "Post Script": "f",
  Tests: "j",
  Documentation: "w",
  Settings: "t",
}

export type Edit = (patch: Partial<Request>) => void

export function RequestPane({
  hidden,
  request,
  saved,
  edit,
  yaml,
  docs,
  changes,
  tab,
  tabs,
  onTab,
  response,
  requestIds,
  inherits,
  token,
  order,
  onOpenInEditor,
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
  yaml: YamlView
  docs: DocumentationView
  changes: ChangesView
  tab: RequestTab
  /** The tabs in view. */
  tabs: RequestTab[]
  onTab: (tab: RequestTab) => void
  response?: SendResult["response"]
  /** Of the whole collection. */
  requestIds: string[]
  inherits: Inherits
  /** Of an OAuth 2 auth, also an inherited one. */
  token?: Token
  /** The scripts of the open phase that run before its own. */
  order: Order
  onOpenInEditor: (path: string) => void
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
  const phase = scriptPhase(REQUEST_TAB_KINDS[tab])
  return (
    <section
      className="pane"
      data-pane="request"
      aria-label="Request"
      inert={hidden}
      tabIndex={-1}
    >
      <Tabs
        tabs={tabs}
        more={{
          tabs: OPTIONAL_TABS,
          ...paneMenu(yaml, docs, changes),
        }}
        jumps={REQUEST_JUMPS}
        value={tab}
        onChange={onTab}
        badges={{
          Headers: enabled(Object.values(request.headers)),
          Params: enabled(request.params),
          Path: pathParams.length || undefined,
          Body: content.body && <Filled />,
          Auth: content.auth && <Filled />,
          Assert: enabled(
            (request.assertions ?? []).map(({ enabled = true }) => ({
              enabled,
            })),
          ),
          Capture: enabled(Object.values(request.captures ?? {})),
          "Pre Script": content.preScript && <Filled />,
          "Post Script": content.postScript && <Filled />,
          Tests: content.tests && <Filled />,
          Settings: content.settings && <Filled />,
        }}
      />
      {changes.isOpen ? (
        <Changes dir={dir} request={saved} />
      ) : yaml.isOpen ? (
        <YamlEditor kind="request" {...{ yaml, dir, variables, response }} />
      ) : tab === "Headers" ? (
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
      ) : tab === "Documentation" ? (
        <DocumentationTab
          value={request.description}
          onChange={(description) => edit({ description })}
        />
      ) : tab === "Body" ? (
        <BodyTab {...{ request, edit, variables, dir, environment }} />
      ) : tab === "Auth" ? (
        <AuthTab
          auth={request.auth ?? { type: "inherit" }}
          savedAuth={saved.auth ?? { type: "inherit" }}
          inherits={inherits}
          token={token}
          variables={variables}
          onChange={(auth) => edit({ auth })}
        />
      ) : tab === "Assert" ? (
        <AssertTab {...{ request, edit, response, variables }} />
      ) : tab === "Capture" ? (
        <CaptureTab {...{ request, edit, response }} />
      ) : phase ? (
        <ScriptTab
          key={phase}
          owner="request"
          id={request.id}
          fields={request}
          {...{ phase, edit, dir, variables, requestIds }}
          {...{ order, onOpenInEditor }}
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
