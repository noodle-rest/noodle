import { useState, type ReactNode } from "react"
import { formatJson } from "../../src/lang/formatJson"
import type { BodyType, FormEntry, Method, Request } from "../../src/schema"
import {
  buildDisplayUrl,
  syncParamsWithUrl,
  syncPathParamsWithUrl,
} from "../../src/ui/urlParams"
import { AuthTab } from "./AuthTab"
import { CodeEditor } from "./CodeEditor"
import { Choice, Select, Setting, Switch, TagsField } from "./controls"
import { headersToRows, rowsToHeaders } from "./rows"
import { RowsEditor } from "./RowsEditor"
import { Tabs } from "./Tabs"
import { urlParts } from "./urlParts"

export const REQUEST_TABS = [
  "Headers",
  "Params",
  "Path",
  "Body",
  "Auth",
  "Settings",
] as const
export type RequestTab = (typeof REQUEST_TABS)[number]

export const METHODS: Method[] = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
]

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
  children,
}: {
  request: Request
  edit: Edit
  /** The Send button. */
  children: ReactNode
}) {
  // The stored URL is normalized, so typing works on its own copy.
  const [typed, setTyped] = useState<string | null>(null)
  const url = buildDisplayUrl(request.url, request.params) ?? ""
  return (
    <div className="url" data-pane="url">
      <select
        className={`method ${request.method}`}
        aria-label="Method"
        value={request.method}
        onChange={(event) => edit({ method: event.target.value as Method })}
      >
        {METHODS.map((method) => (
          <option key={method}>{method}</option>
        ))}
      </select>
      <div className="url-text mono">
        <input
          aria-label="URL"
          placeholder="https://api.example.com/users"
          spellCheck={false}
          value={typed ?? url}
          onFocus={() => setTyped(url)}
          onBlur={() => setTyped(null)}
          onChange={(event) => {
            setTyped(event.target.value)
            edit(urlPatch(request, event.target.value))
          }}
        />
        {/* Covers the input while it is not being edited. */}
        <span aria-hidden>
          {urlParts(url).map(({ text, kind }, index) => (
            <span key={index} className={`part-${kind}`}>
              {text}
            </span>
          ))}
        </span>
      </div>
      {children}
    </div>
  )
}

export function RequestPane({
  request,
  saved,
  edit,
  tab,
  onTab,
  collectionTlsVerify,
}: {
  request: Request
  saved: Request
  edit: Edit
  tab: RequestTab
  onTab: (tab: RequestTab) => void
  collectionTlsVerify: boolean
}) {
  const enabled = (rows: { enabled: boolean }[]) =>
    rows.filter((row) => row.enabled).length || undefined
  const pathParams = syncPathParamsWithUrl(
    request.pathParams ?? [],
    request.url,
  )
  return (
    <section className="pane" data-pane="request" aria-label="Request">
      <Tabs
        tabs={REQUEST_TABS}
        value={tab}
        onChange={onTab}
        badges={{
          Headers: enabled(Object.values(request.headers)),
          Params: enabled(request.params),
          Path: pathParams.length || undefined,
        }}
      />
      {tab === "Headers" ? (
        <RowsEditor
          nouns="header"
          uniqueNames
          rows={headersToRows(request.headers)}
          onChange={(rows) => edit({ headers: rowsToHeaders(rows) })}
        />
      ) : tab === "Params" ? (
        <RowsEditor
          nouns="parameter"
          rows={request.params}
          onChange={(params) => edit({ params })}
        />
      ) : tab === "Path" ? (
        pathParams.length ? (
          <RowsEditor
            nouns="path parameter"
            fixedNames
            rows={pathParams}
            onChange={(rows) => edit({ pathParams: rows })}
          />
        ) : (
          <p className="empty">
            Add a part like :id to the URL to use a path parameter.
          </p>
        )
      ) : tab === "Body" ? (
        <BodyTab request={request} edit={edit} />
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

function BodyTab({ request, edit }: { request: Request; edit: Edit }) {
  const [formatError, setFormatError] = useState(false)
  const type = request.bodyType ?? "json"
  const body = request.body ?? ""
  const setBody = (next: string) => {
    setFormatError(false)
    edit({ body: next })
  }
  return (
    <>
      <div className="toolbar">
        <Select
          quiet
          aria-label="Body type"
          value={type}
          onChange={(event) =>
            edit({ bodyType: event.target.value as BodyType })
          }
        >
          {Object.entries(BODY_TYPES).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </Select>
        {formatError && (
          <span className="error" role="alert">
            The body is not valid JSON, so it was not formatted.
          </span>
        )}
        {type === "json" && (
          <button
            className="btn quiet end"
            onClick={() => {
              const formatted = formatJson(body)
              // formatJson returns text that it cannot parse unchanged.
              try {
                JSON.parse(body)
                setBody(formatted)
              } catch {
                setFormatError(true)
              }
            }}
          >
            Format
          </button>
        )}
      </div>
      {type === "json" || type === "xml" ? (
        <CodeEditor
          label="Request body"
          language={type}
          value={body}
          onChange={setBody}
        />
      ) : type === "multipart" || type === "urlencoded" ? (
        <RowsEditor
          key={type}
          nouns="field"
          fileValues={type === "multipart"}
          rows={request.formData ?? []}
          onChange={(rows) =>
            edit({
              formData: rows.map((row): FormEntry => ({
                ...row,
                type: row.type ?? "text",
              })),
            })
          }
        />
      ) : type === "binary" ? (
        <div className="settings">
          <Setting wide label="File" help="@/ stands for your home folder.">
            {(field) => (
              <input
                {...field}
                className="field mono"
                placeholder="@/path/to/file"
                spellCheck={false}
                value={request.filePath ?? ""}
                onChange={(event) => edit({ filePath: event.target.value })}
              />
            )}
          </Setting>
        </div>
      ) : (
        <p className="empty">This request has no body.</p>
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
        <Setting label="Timeout" help="0 waits without a limit.">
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
        <Setting label="Send cookies">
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
        <Setting label="Follow redirects">
          {(field) => (
            <Switch
              {...field}
              checked={follow}
              onChange={(on) => edit({ followRedirects: on })}
            />
          )}
        </Setting>
        <Setting label="Max redirects" off={!follow}>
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
        <Setting wide label="Tags">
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
        <Setting wide label="Description">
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
