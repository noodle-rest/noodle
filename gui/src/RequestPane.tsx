import { useEffect, useState, type ReactNode } from "react"
import type { BodyType, FormEntry, Method, Request } from "../../src/schema"
import {
  applyCodeEdits,
  formatJsonCode,
} from "../../src/ui/editor/codeFormatting"
import { requestTabContent } from "../../src/ui/requestTabContent"
import {
  buildDisplayUrl,
  syncParamsWithUrl,
  syncPathParamsWithUrl,
} from "../../src/ui/urlParams"
import { AuthTab } from "./AuthTab"
import { CodeEditor } from "./CodeEditor"
import {
  Choice,
  Select,
  Setting,
  Switch,
  TagsField,
  optionsOf,
} from "./controls"
import { call, type TabPrefs } from "./noodle"
import { headersToRows, rowsToHeaders } from "./rows"
import { RowsEditor } from "./RowsEditor"
import { Tabs } from "./Tabs"
import { VarInput } from "./VarInput"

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

export const METHODS = (
  ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as Method[]
).map((id) => ({ id, label: id, className: `method ${id}` }))

const BODY_TYPES: Record<BodyType, string> = {
  none: "None",
  json: "JSON",
  xml: "XML",
  multipart: "Multipart Form",
  urlencoded: "Form URL-Encoded",
  binary: "Binary",
}

type Edit = (patch: Partial<Request>) => void

/** Applies a typed URL: its query and path tokens become parameters. */
export function urlPatch(request: Request, url: string): Partial<Request> {
  const { baseUrl, params } = syncParamsWithUrl(request.params, url)
  const pathParams = syncPathParamsWithUrl(request.pathParams ?? [], url)
  return {
    url: baseUrl,
    params,
    ...((request.pathParams || pathParams.length > 0) && { pathParams }),
  }
}

export function UrlField({
  request,
  edit,
  variables,
  children,
}: {
  request: Request
  edit: Edit
  /** Names in the active environment, when they are known. */
  variables?: string[]
  /** The buttons at the end. */
  children: ReactNode
}) {
  return (
    <div className="url" data-pane="url" tabIndex={-1}>
      <Select
        look="bare"
        jump="m"
        aria-label="Method"
        options={METHODS}
        value={request.method}
        onChange={(method) => edit({ method })}
      />
      <VarInput
        url
        jump="u"
        label="URL"
        placeholder="https://api.example.com/users"
        value={buildDisplayUrl(request.url, request.params) ?? ""}
        variables={variables}
        onChange={(url) => edit(urlPatch(request, url))}
      />
      {children}
    </div>
  )
}

/** The method and URL in a form, by the names `method` and `url`. */
export function AddressField({
  request,
  variables,
}: {
  request?: Request
  variables?: string[]
}) {
  const [url, setUrl] = useState(
    () => (request && buildDisplayUrl(request.url, request.params)) ?? "",
  )
  return (
    <div className="address">
      <span>URL</span>
      <Select
        name="method"
        aria-label="Method"
        defaultValue={request?.method}
        options={METHODS}
      />
      <div className="field">
        <VarInput
          url
          label="URL"
          placeholder="https://api.example.com"
          value={url}
          variables={variables}
          onChange={setUrl}
        />
      </div>
      <input type="hidden" name="url" value={url} />
    </div>
  )
}

/** Marks a tab that holds something. */
const Filled = () => <i className="filled" role="img" aria-label="Not empty" />

export function RequestPane({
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

function BodyTab({
  request,
  edit,
  variables,
  dir,
  environment,
}: {
  request: Request
  edit: Edit
  variables?: string[]
  dir: string
  environment?: string
}) {
  const [formatError, setFormatError] = useState(false)
  const type = request.bodyType ?? "json"
  const body = request.body ?? ""
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    if (type !== "json") return
    let current = true
    const check = async () => {
      const found = await call("bodyProblem", { dir, environment, body }).catch(
        () => null,
      )
      if (current) setProblem(found)
    }
    const timer = setTimeout(check, 300)
    return () => {
      current = false
      clearTimeout(timer)
    }
    // New variable names mean that the environment was read again.
  }, [dir, environment, variables, body, type])
  const setBody = (next: string) => {
    setFormatError(false)
    edit({ body: next })
  }
  return (
    <>
      <div className="toolbar" tabIndex={-1} data-field="body">
        <Select
          look="quiet"
          aria-label="Body type"
          options={optionsOf(BODY_TYPES)}
          value={type}
          onChange={(bodyType) => edit({ bodyType })}
        />
        {formatError && (
          <span className="error" role="alert">
            The body is not valid JSON, so it was not formatted.
          </span>
        )}
        {type === "json" && (
          <button
            className="btn quiet end"
            data-action="format"
            onClick={() => {
              const edits = formatJsonCode(body)
              if (edits) setBody(applyCodeEdits(body, edits))
              else setFormatError(true)
            }}
          >
            Format
          </button>
        )}
      </div>
      {type === "json" || type === "xml" ? (
        <CodeEditor
          template
          variables={variables}
          label="Request body"
          language={type}
          value={body}
          onChange={setBody}
        />
      ) : type === "multipart" || type === "urlencoded" ? (
        <RowsEditor
          key={type}
          body
          variables={variables}
          nouns="field"
          fileValues={type === "multipart"}
          rows={request.formData ?? []}
          onChange={(rows) =>
            edit({
              formData: rows.map((row): FormEntry => ({
                ...row,
                type: row.type === "file" ? "file" : "text",
              })),
            })
          }
        />
      ) : type === "binary" ? (
        <div className="settings">
          <Setting
            field="filePath"
            wide
            label="File"
            help="@/ stands for your home folder."
          >
            {(field) => (
              <div {...field} role="group" className="field">
                <VarInput
                  paths
                  label="File"
                  placeholder="@/path/to/file"
                  value={request.filePath ?? ""}
                  variables={variables}
                  onChange={(filePath) => edit({ filePath })}
                />
              </div>
            )}
          </Setting>
        </div>
      ) : (
        <p className="empty">This request has no body.</p>
      )}
      {type === "json" && problem && (
        <p className="error body-problem" role="status">
          {problem}
        </p>
      )}
    </>
  )
}

const wholeNumber = (text: string) => Math.max(0, Math.floor(Number(text) || 0))

function SettingsTab({
  request,
  edit,
  collectionTlsVerify,
}: {
  request: Request
  edit: Edit
  collectionTlsVerify: boolean
}) {
  const verify = request.tls?.verify
  const tls = verify === undefined ? "inherit" : verify ? "on" : "off"
  const follow = request.followRedirects ?? true
  return (
    <div className="settings">
      <section className="group">
        <h3>Connection</h3>
        <Setting
          field="timeout"
          label="Timeout"
          help="0 waits without a limit."
        >
          {(field) => (
            <div className="field number">
              <input
                {...field}
                type="number"
                min={0}
                value={request.timeout}
                onChange={(event) =>
                  edit({ timeout: wholeNumber(event.target.value) })
                }
              />
              <span>ms</span>
            </div>
          )}
        </Setting>
        <Setting
          field="tls"
          label="TLS verification"
          help={
            tls === "inherit"
              ? `${collectionTlsVerify ? "On" : "Off"} in the collection settings.`
              : tls === "on"
                ? "Certificates are checked."
                : "Certificates are not checked."
          }
          warn={!(verify ?? collectionTlsVerify)}
        >
          {(field) => (
            <Choice
              {...field}
              options={[
                { id: "inherit", label: "Inherit" },
                { id: "on", label: "On" },
                { id: "off", label: "Off" },
              ]}
              value={tls}
              onChange={(next) =>
                edit({
                  tls:
                    next === "inherit" ? undefined : { verify: next === "on" },
                })
              }
            />
          )}
        </Setting>
        <Setting field="sendCookies" label="Send cookies">
          {(field) => (
            <Switch
              {...field}
              checked={request.sendCookies ?? true}
              onChange={(on) => edit({ sendCookies: on ? undefined : false })}
            />
          )}
        </Setting>
      </section>
      <section className="group">
        <h3>Redirects</h3>
        <Setting field="followRedirects" label="Follow redirects">
          {(field) => (
            <Switch
              {...field}
              checked={follow}
              onChange={(on) => edit({ followRedirects: on })}
            />
          )}
        </Setting>
        <Setting field="maxRedirects" label="Max redirects" off={!follow}>
          {(field) => (
            <div className="field number">
              <input
                {...field}
                type="number"
                min={0}
                disabled={!follow}
                value={request.maxRedirects ?? 5}
                onChange={(event) =>
                  edit({ maxRedirects: wholeNumber(event.target.value) })
                }
              />
            </div>
          )}
        </Setting>
      </section>
      <section className="group">
        <h3>Details</h3>
        <Setting wide field="tags" label="Tags">
          {({ id }) => (
            <TagsField
              id={id}
              tags={request.tags ?? []}
              onChange={(tags) =>
                edit({ tags: tags.length ? tags : undefined })
              }
            />
          )}
        </Setting>
        <Setting wide field="description" label="Description">
          {(field) => (
            <textarea
              {...field}
              className="field"
              placeholder="Markdown"
              value={request.description ?? ""}
              onChange={(event) =>
                edit({ description: event.target.value || undefined })
              }
            />
          )}
        </Setting>
      </section>
    </div>
  )
}
