import { useState, type ReactNode } from "react"
import type { Method, Request } from "../../../src/schema"
import {
  buildDisplayUrl,
  syncParamsWithUrl,
  syncPathParamsWithUrl,
} from "../../../src/ui/urlParams"
import { Select } from "../components/controls"
import { VarInput } from "../editor/VarInput"
import type { Edit } from "./RequestPane"

const METHODS = (
  ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"] as Method[]
).map((id) => ({ id, label: id, className: `method ${id}` }))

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
  locked,
  children,
}: {
  request: Request
  edit: Edit
  /** The YAML has a problem, and a change here would replace it. */
  locked: boolean
  /** Names in the active environment, when they are known. */
  variables?: string[]
  /** The buttons at the end. */
  children: ReactNode
}) {
  return (
    <div
      className="url"
      data-pane="url"
      data-locked={locked || undefined}
      title={locked ? "Fix the YAML first" : undefined}
      tabIndex={-1}
    >
      <div className="parts" inert={locked}>
        <Select
          look="quiet"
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
          pathParams={request.pathParams}
          variables={variables}
          onChange={(url) => edit(urlPatch(request, url))}
        />
      </div>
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
