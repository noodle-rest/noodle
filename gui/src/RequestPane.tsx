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
        <select
          className="plain"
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
        </select>
        {formatError && (
          <span className="error" role="alert">
            The body is not valid JSON, so it was not formatted.
          </span>
        )}
        {type === "json" && (
          <button
            className="plain end"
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
        <div className="fields">
          <label>
            <span>File</span>
            <input
              className="mono"
              placeholder="@/path/to/file"
              spellCheck={false}
              value={request.filePath ?? ""}
              onChange={(event) => edit({ filePath: event.target.value })}
            />
            <small>@/ stands for your home folder.</small>
          </label>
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
  const [tags, setTags] = useState<string | null>(null)
  const verify = request.tls?.verify
  return (
    <div className="fields">
      <label>
        <span>Tags</span>
        <input
          placeholder="smoke, users"
          value={tags ?? request.tags?.join(", ") ?? ""}
          onBlur={() => setTags(null)}
          onChange={(event) => {
            setTags(event.target.value)
            const list = event.target.value
              .split(",")
              .map((tag) => tag.trim())
              .filter(Boolean)
            edit({ tags: list.length ? [...new Set(list)] : undefined })
          }}
        />
        <small>Separate tags with commas.</small>
      </label>
      <label>
        <span>Timeout in milliseconds</span>
        <input
          type="number"
          min={0}
          value={request.timeout}
          onChange={(event) =>
            edit({ timeout: wholeNumber(event.target.value) })
          }
        />
        <small>0 waits without a limit.</small>
      </label>
      <label>
        <span>Follow redirects</span>
        <input
          type="checkbox"
          checked={request.followRedirects ?? true}
          onChange={(event) => edit({ followRedirects: event.target.checked })}
        />
      </label>
      <label>
        <span>Max redirects</span>
        <input
          type="number"
          min={0}
          value={request.maxRedirects ?? 5}
          onChange={(event) =>
            edit({ maxRedirects: wholeNumber(event.target.value) })
          }
        />
      </label>
      <label>
        <span>TLS verification</span>
        <select
          value={verify === undefined ? "inherit" : String(verify)}
          onChange={(event) =>
            edit({
              tls:
                event.target.value === "inherit"
                  ? undefined
                  : { verify: event.target.value === "true" },
            })
          }
        >
          <option value="inherit">
            Inherit ({collectionTlsVerify ? "verify" : "do not verify"})
          </option>
          <option value="true">Verify</option>
          <option value="false">Do not verify</option>
        </select>
      </label>
      <label>
        <span>Send cookies</span>
        <input
          type="checkbox"
          checked={request.sendCookies ?? true}
          onChange={(event) =>
            edit({ sendCookies: event.target.checked ? undefined : false })
          }
        />
      </label>
      <label className="tall">
        <span>Description</span>
        <textarea
          rows={5}
          placeholder="Markdown"
          value={request.description ?? ""}
          onChange={(event) =>
            edit({ description: event.target.value || undefined })
          }
        />
      </label>
    </div>
  )
}
