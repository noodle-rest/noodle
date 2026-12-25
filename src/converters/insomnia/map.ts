import type {
  Auth,
  CollectionItem,
  Environment,
  FormEntry,
  KvEntry,
  ParamEntry,
  Request,
  ScriptFields,
} from "../../schema"
import type {
  ImportResult,
  ScriptImportWarning,
  UnsupportedImportWarning,
} from "../index"
import {
  scriptCompatibility,
  unconvertedScriptWarning,
} from "../scriptCompatibility"
import {
  descriptionFields,
  FIELD_DESCRIPTIONS_MESSAGE,
  fieldWarner,
  hasDescription,
  METHOD_UPPER,
  setOwn,
  slugify,
  type FieldWarn,
} from "../shared"
import { defaultOAuth1Auth, defaultOAuth2Auth } from "../../auth/defaults"

type RawResource = Record<string, unknown>
type InsomniaWarning = ScriptImportWarning | UnsupportedImportWarning

const AUTH_LABELS: Record<string, string> = {
  digest: "Digest",
  hawk: "Hawk",
  iam: "AWS IAM",
  asap: "ASAP",
  netrc: "Netrc",
}

// Settings of supported auth types that have no Noodle field.
const LOST_AUTH_SETTINGS: Record<string, string[]> = {
  basic: ["useISO88591"],
  oauth2: ["state", "resource", "origin"],
}

// Settings with the value that needs no warning.
const REQUEST_SETTINGS: Record<string, boolean> = {
  settingStoreCookies: true,
  settingSendCookies: true,
  settingDisableRenderRequestBody: false,
  settingEncodeUrl: true,
  settingRebuildPath: true,
}

// Resources handled elsewhere, or metadata that is not the user's content.
const EXPECTED_RESOURCES = new Set([
  "workspace",
  "environment",
  "unit_test",
  "unit_test_suite",
  "project",
  "settings",
  "workspace_meta",
  "request_meta",
  "request_group_meta",
  "grpc_request_meta",
])

const RESOURCE_LABELS: Record<string, string> = {
  grpc_request: "gRPC requests",
  websocket_request: "WebSocket requests",
  websocket_payload: "WebSocket messages",
  socketio_request: "Socket.IO requests",
  socketio_payload: "Socket.IO messages",
  mcp_request: "MCP requests",
  api_spec: "API design documents",
  proto_file: "Proto files",
  proto_directory: "Proto folders",
  cookie_jar: "Saved cookies",
  mock_server: "Mock servers",
  mock_route: "Mock routes",
  client_certificate: "Client certificates",
  ca_certificate: "CA certificates",
  response: "Saved responses",
}

function hasEntries(value: unknown): boolean {
  return (
    typeof value === "object" && value !== null && Object.keys(value).length > 0
  )
}

// Nunjucks tags, filters, and nested names that convertTpl leaves behind.
function hasTemplate(value: unknown): boolean {
  return /\{[{%]/.test(JSON.stringify(value))
}

function asRecord(value: unknown): RawResource | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as RawResource)
    : undefined
}

function stringValue(value: unknown): string {
  return typeof value === "string" ? value : ""
}

export function convertTpl(value: string): string {
  return value.replace(/\{\{\s*(?:_\.\s*)?(\w+)\s*\}\}/g, "$$$1")
}

function uniqueId(candidate: string, usedIds: Set<string>): string {
  if (!usedIds.has(candidate)) return candidate
  let n = 2
  while (usedIds.has(`${candidate}-${n}`)) n++
  return `${candidate}-${n}`
}

function mapPairs(value: unknown): ParamEntry[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const pair = asRecord(item)
    const name = stringValue(pair?.name).trim()
    if (!name) return []
    return [
      {
        name,
        value: convertTpl(stringValue(pair?.value)),
        enabled: pair?.disabled !== true,
      },
    ]
  })
}

function mapHeaders(value: unknown, warn: FieldWarn): Record<string, KvEntry> {
  const headers: Record<string, KvEntry> = {}
  const pairs = mapPairs(value)
  if (new Set(pairs.map((pair) => pair.name)).size < pairs.length)
    warn(
      "unsupported-header",
      "headers",
      "A header is listed more than once; only the last one was kept.",
    )
  for (const pair of pairs) {
    headers[pair.name] = { value: pair.value, enabled: pair.enabled }
  }
  return headers
}

function mapAuth(value: unknown, warn: FieldWarn): Auth {
  const auth = asRecord(value)
  if (!auth || auth.type === undefined) return { type: "inherit" }
  if (auth.disabled === true) return { type: "none" }
  const warnAuth = (message: string) =>
    warn("unsupported-auth", "authentication", message)
  const type = stringValue(auth.type)
  const lost = Object.hasOwn(LOST_AUTH_SETTINGS, type)
    ? LOST_AUTH_SETTINGS[type]!.filter((name) => auth[name])
    : []
  if (type === "bearer" && !/^(bearer)?$/i.test(stringValue(auth.prefix)))
    lost.push("prefix")
  if (lost.length)
    warnAuth(`Auth settings were not imported: ${lost.join(", ")}.`)

  if (auth.type === "bearer") {
    return { type: "bearer", token: convertTpl(stringValue(auth.token)) }
  }
  if (auth.type === "basic") {
    return {
      type: "basic",
      user: convertTpl(stringValue(auth.username)),
      pass: convertTpl(stringValue(auth.password)),
    }
  }
  if (auth.type === "ntlm") {
    return {
      type: "ntlm",
      username: convertTpl(stringValue(auth.username)),
      password: convertTpl(stringValue(auth.password)),
      domain: convertTpl(stringValue(auth.domain)),
      workstation: convertTpl(stringValue(auth.workstation)),
    }
  }
  if (auth.type === "apikey") {
    if (auth.addTo === "cookie")
      warnAuth(
        "API keys in cookies are unsupported; the key was set as a header.",
      )
    return {
      type: "api_key",
      key: stringValue(auth.key),
      value: convertTpl(stringValue(auth.value)),
      placement: auth.addTo === "query" ? "query" : "header",
    }
  }
  if (auth.type === "oauth1") {
    const defaults = defaultOAuth1Auth()
    const signature =
      stringValue(auth.signatureMethod) || defaults.signature_method
    const supported = [
      "HMAC-SHA1",
      "HMAC-SHA256",
      "HMAC-SHA512",
      "RSA-SHA1",
      "RSA-SHA256",
      "RSA-SHA512",
      "PLAINTEXT",
    ].includes(signature)
    if (!supported)
      warnAuth(
        `The OAuth 1.0 signature method is unsupported; ${defaults.signature_method} was set instead.`,
      )
    return {
      ...defaults,
      consumer_key: convertTpl(stringValue(auth.consumerKey)),
      consumer_secret: convertTpl(stringValue(auth.consumerSecret)),
      access_token: convertTpl(
        stringValue(auth.tokenKey) || stringValue(auth.accessToken),
      ),
      access_token_secret: convertTpl(stringValue(auth.tokenSecret)),
      signature_method: supported
        ? (signature as typeof defaults.signature_method)
        : defaults.signature_method,
      private_key: convertTpl(stringValue(auth.privateKey)),
      realm: convertTpl(stringValue(auth.realm)),
      callback_url: convertTpl(stringValue(auth.callbackUrl)),
      verifier: convertTpl(stringValue(auth.verifier)),
      nonce: convertTpl(stringValue(auth.nonce)),
      timestamp: convertTpl(stringValue(auth.timestamp)),
      placement:
        auth.addTo === "query" || auth.addTo === "body" ? auth.addTo : "header",
      include_body_hash: auth.includeBodyHash === true,
    }
  }
  if (auth.type === "oauth2") {
    const defaults = defaultOAuth2Auth()
    const rawGrant = stringValue(auth.grantType || auth.grant_type)
    const grant_type =
      rawGrant === "client_credentials" ||
      rawGrant === "implicit" ||
      rawGrant === "password"
        ? rawGrant
        : "authorization_code"
    if (rawGrant && rawGrant !== grant_type)
      warnAuth(
        "The OAuth 2.0 grant type is unsupported; authorization code was set instead.",
      )
    return {
      ...defaults,
      grant_type,
      authorization_url: convertTpl(stringValue(auth.authorizationUrl)),
      access_token_url: convertTpl(stringValue(auth.accessTokenUrl)),
      refresh_token_url: convertTpl(stringValue(auth.refreshTokenUrl)),
      client_id: convertTpl(stringValue(auth.clientId)),
      client_secret: convertTpl(stringValue(auth.clientSecret)),
      username: convertTpl(stringValue(auth.username)),
      password: convertTpl(stringValue(auth.password)),
      scope: convertTpl(stringValue(auth.scope)),
      audience: convertTpl(stringValue(auth.audience)),
      redirect_uri:
        convertTpl(stringValue(auth.redirectUrl || auth.redirectUri)) ||
        defaults.redirect_uri,
      pkce: auth.usePkceGrant !== false,
      pkce_method: auth.pkceMethod === "plain" ? "plain" : "S256",
      credentials_placement:
        auth.credentialsInBody === false ? "basic" : "body",
      token_placement: auth.addTo === "query" ? "query" : "header",
      token_prefix: stringValue(auth.tokenPrefix) || defaults.token_prefix,
    }
  }
  if (type && type !== "none")
    warnAuth(
      `${Object.hasOwn(AUTH_LABELS, type) ? `${AUTH_LABELS[type]} auth` : "This auth type"} is unsupported; auth was set to none.`,
    )
  return { type: "none" }
}

function mapBody(
  value: unknown,
): Pick<Request, "body" | "bodyType" | "formData" | "filePath"> {
  const body = asRecord(value)
  if (!body) return {}
  const mimeType = stringValue(body.mimeType)
    .split(";", 1)[0]!
    .trim()
    .toLowerCase()

  if (typeof body.fileName === "string") {
    return { bodyType: "binary", filePath: convertTpl(body.fileName) }
  }

  if (mimeType === "application/x-www-form-urlencoded") {
    return { bodyType: "urlencoded", formData: mapFormData(body.params) }
  }
  if (mimeType === "multipart/form-data") {
    return { bodyType: "multipart", formData: mapFormData(body.params) }
  }

  const text = typeof body.text === "string" ? convertTpl(body.text) : undefined
  if (text === undefined) return {}
  if (mimeType === "application/json" || mimeType.endsWith("+json")) {
    return { body: text, bodyType: "json" }
  }
  if (
    mimeType === "application/xml" ||
    mimeType === "text/xml" ||
    mimeType.endsWith("+xml")
  ) {
    return { body: text, bodyType: "xml" }
  }
  return { body: text }
}

function mapFormData(value: unknown): FormEntry[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((item) => {
    const pair = asRecord(item)
    const name = stringValue(pair?.name).trim()
    if (!name) return []
    const isFile = pair?.type === "file" || typeof pair?.fileName === "string"
    return [
      {
        name,
        value: convertTpl(
          stringValue(isFile ? (pair?.fileName ?? pair?.value) : pair?.value),
        ),
        enabled: pair?.disabled !== true,
        type: isFile ? "file" : "text",
      },
    ]
  })
}

function requestMethod(resource: RawResource): Request["method"] | undefined {
  const rawMethod = resource.method
  if (
    rawMethod !== undefined &&
    rawMethod !== null &&
    typeof rawMethod !== "string"
  ) {
    return undefined
  }
  const methodKey =
    typeof rawMethod === "string" ? rawMethod.trim().toLowerCase() : ""
  return methodKey === "" ? "GET" : METHOD_UPPER[methodKey]
}

function mapRequest(
  resource: RawResource,
  id: string,
  method: Request["method"],
  warn: FieldWarn,
): Request {
  const settings = Object.keys(REQUEST_SETTINGS).filter(
    (name) => resource[name] === !REQUEST_SETTINGS[name],
  )
  if (settings.length)
    warn(
      "unsupported-setting",
      "settings",
      `Settings were not imported: ${settings.join(", ")}.`,
    )
  const followRedirects = resource.settingFollowRedirects
  const request: Request = {
    id,
    name: stringValue(resource.name) || "Untitled Request",
    method,
    url: convertTpl(stringValue(resource.url) || "$base_url"),
    timeout: 0,
    ...(followRedirects === "always" ? { followRedirects: true } : {}),
    ...(followRedirects === "never" ? { followRedirects: false } : {}),
    headers: mapHeaders(resource.headers, warn),
    params: mapPairs(resource.parameters),
    pathParams: mapPairs(resource.pathParameters),
    ...mapBody(resource.body),
    auth: mapAuth(resource.authentication, warn),
  }
  if (
    request.body &&
    !request.bodyType &&
    !Object.entries(request.headers).some(
      ([name, header]) =>
        name.toLowerCase() === "content-type" && header.enabled,
    )
  )
    warn(
      "unsupported-body",
      "body",
      "Noodle has no body type for this text. Set the Content-Type header by hand.",
    )
  if (
    [
      resource.headers,
      resource.parameters,
      resource.pathParameters,
      asRecord(resource.body)?.params,
    ].some((fields) => Array.isArray(fields) && fields.some(hasDescription))
  )
    warn("unsupported-description", "description", FIELD_DESCRIPTIONS_MESSAGE)
  if (hasTemplate(request))
    warn(
      "unsupported-variable",
      "template",
      "Template tags, filters, and nested variables were copied as written. Replace them by hand.",
    )
  return request
}

function envValue(value: unknown): string | undefined {
  return typeof value === "string"
    ? convertTpl(value).replace(/\r\n?|\n/g, "\\n")
    : JSON.stringify(value)
}

function metaSortKey(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined
}

function mapEnvironmentVars(
  resource: RawResource,
  byId: Map<string, RawResource>,
): Record<string, string> {
  const chain: RawResource[] = []
  const seen = new Set<string>()
  let current: RawResource | undefined = resource

  while (current) {
    const id = stringValue(current._id)
    if (id && seen.has(id)) break
    if (id) seen.add(id)
    chain.push(current)

    const parent = byId.get(stringValue(current.parentId))
    current = parent?._type === "environment" ? parent : undefined
  }

  const vars: Record<string, string> = {}
  for (const environment of chain.reverse()) {
    const data = asRecord(environment.data)
    if (!data) continue
    for (const [key, value] of Object.entries(data)) {
      const serialized = envValue(value)
      if (serialized !== undefined) setOwn(vars, key, serialized)
    }
  }
  return vars
}

function mapEnvironments(
  resources: RawResource[],
  workspaceId: string,
  warnFor: (resource: RawResource) => FieldWarn,
): Environment[] {
  const byId = new Map(
    resources.flatMap((resource) => {
      const id = resource._id
      return typeof id === "string" ? [[id, resource] as const] : []
    }),
  )
  const envs: Environment[] = []
  const usedNames = new Set<string>()
  for (const resource of resources) {
    if (resource._type !== "environment") continue
    const parentId = stringValue(resource.parentId)
    const parent = byId.get(parentId)
    if (
      typeof resource._id !== "string" ||
      (parentId !== workspaceId && parent?._type !== "environment")
    ) {
      if (hasEntries(resource.data))
        warnFor(resource)(
          "unsupported-variable",
          "environment",
          "The environment does not belong to the workspace and was omitted.",
        )
      continue
    }
    const vars = mapEnvironmentVars(resource, byId)
    if (Object.keys(vars).length > 0) {
      const name = uniqueId(
        (stringValue(resource.name) || "default")
          .replace(/\.\./g, "-")
          .replace(/[\\/]/g, "-") || "default",
        usedNames,
      )
      usedNames.add(name)
      if (hasTemplate(resource.data))
        warnFor(resource)(
          "unsupported-variable",
          "environment",
          "A value refers to another variable, which Noodle does not resolve. Enter the full value.",
        )
      envs.push({
        name,
        vars,
      })
    }
  }
  return envs
}

export async function mapExport(
  root: RawResource,
): Promise<ImportResult<InsomniaWarning>> {
  const rawResources = root.resources
  if (
    !Array.isArray(rawResources) ||
    rawResources.some((item) => !asRecord(item))
  ) {
    throw new Error(
      "converters.insomnia.import: resources must be an array of objects",
    )
  }
  const resources = rawResources as RawResource[]
  const warnings: InsomniaWarning[] = []
  const scriptFields = new Map<RawResource, ScriptFields>()
  const resourcesById = new Map(
    resources.map((resource) => [stringValue(resource._id), resource]),
  )
  function itemPath(resource: RawResource): string[] {
    const path: string[] = []
    const visited = new Set<RawResource>()
    let current: RawResource | undefined = resource
    while (current && !visited.has(current)) {
      visited.add(current)
      path.unshift(
        stringValue(current.name) || stringValue(current._id) || "unnamed",
      )
      current = resourcesById.get(stringValue(current.parentId))
    }
    return path
  }
  const warnFor = (resource: RawResource) =>
    fieldWarner("insomnia", itemPath(resource), warnings)
  for (const resource of resources) {
    if (
      ![
        "workspace",
        "request_group",
        "folder",
        "request",
        "unit_test",
      ].includes(stringValue(resource._type))
    )
      continue
    const path = itemPath(resource)
    for (const phase of [
      "preRequestScript",
      "afterResponseScript",
      ...(resource._type === "unit_test" ? ["code"] : []),
    ]) {
      if (!stringValue(resource[phase]).trim()) continue
      const target = phase === "preRequestScript" ? "pre" : "post"
      const source = stringValue(resource[phase])
      const analysis = await scriptCompatibility(source, target)
      if (
        resource._type === "request" &&
        phase !== "code" &&
        requestMethod(resource) &&
        analysis.compatible
      ) {
        const fields = scriptFields.get(resource) ?? {}
        fields.scripts = {
          ...fields.scripts,
          [target]: source,
        } as ScriptFields["scripts"]
        scriptFields.set(resource, fields)
      } else
        warnings.push(
          unconvertedScriptWarning(
            "insomnia",
            path,
            phase === "code" ? "test" : phase,
            analysis.compatible ? undefined : analysis,
          ),
        )
    }
  }
  const workspaces = resources.filter(
    (resource) => resource._type === "workspace",
  )
  if (workspaces.length !== 1) {
    throw new Error(
      "converters.insomnia.import: expected exactly one workspace; export a single project instead",
    )
  }
  const workspace = workspaces[0]!
  const workspaceId = stringValue(workspace._id)
  if (!workspaceId) {
    throw new Error("converters.insomnia.import: workspace is missing _id")
  }

  const children = new Map<string, RawResource[]>()
  for (const resource of resources) {
    const parentId = stringValue(resource.parentId)
    if (!parentId) continue
    const items = children.get(parentId) ?? []
    items.push(resource)
    children.set(parentId, items)
  }
  for (const items of children.values()) {
    items.sort((a, b) => {
      const aKey = metaSortKey(a.metaSortKey)
      const bKey = metaSortKey(b.metaSortKey)
      if (aKey === undefined) return bKey === undefined ? 0 : 1
      if (bKey === undefined) return -1
      return aKey - bKey
    })
  }

  // Settings that requests inherit from a folder or workspace in Insomnia.
  function warnContainer(resource: RawResource): void {
    const warn = warnFor(resource)
    const auth = asRecord(resource.authentication)
    if (auth?.type && auth.type !== "none" && auth.disabled !== true)
      warn(
        "unsupported-auth",
        "authentication",
        "Folder auth was not imported. Set it in the folder's Auth tab.",
      )
    if (mapPairs(resource.headers).length)
      warn(
        "unsupported-header",
        "headers",
        "Folder headers were not imported. Set them in the folder's Headers tab.",
      )
    if (hasEntries(resource.environment))
      warn(
        "unsupported-variable",
        "environment",
        "Folder variables were not imported. Add them to an environment.",
      )
  }

  const usedIds = new Set<string>()
  const reached = new Set<RawResource>()
  function mapItems(
    parentId: string,
    parentPath: string,
    ancestorIds = new Set<string>(),
  ): CollectionItem[] {
    const items: CollectionItem[] = []
    let index = 0
    for (const resource of children.get(parentId) ?? []) {
      index++
      if (resource._type === "request_group" || resource._type === "folder") {
        const resourceId = stringValue(resource._id)
        if (resourceId && ancestorIds.has(resourceId)) continue
        reached.add(resource)
        warnContainer(resource)
        const folderId = uniqueId(
          slugify(stringValue(resource.name)) || `folder-${index}`,
          usedIds,
        )
        usedIds.add(folderId)
        const path = parentPath ? `${parentPath}/${folderId}` : folderId
        const childAncestorIds = new Set(ancestorIds)
        if (resourceId) childAncestorIds.add(resourceId)
        items.push({
          type: "folder",
          data: {
            id: folderId,
            name: stringValue(resource.name) || folderId,
            path,
            ...descriptionFields(resource.description),
            children: mapItems(resourceId, path, childAncestorIds),
          },
        })
      } else if (resource._type === "request") {
        reached.add(resource)
        const method = requestMethod(resource)
        if (!method) {
          warnFor(resource)(
            "unsupported-method",
            "method",
            "Noodle cannot send this method. The request was skipped.",
          )
          continue
        }
        const baseId = slugify(
          `${stringValue(resource.method) || "GET"}-${stringValue(resource.name)}`,
        )
        const requestId = uniqueId(
          parentPath
            ? `${parentPath}/${baseId || `request-${index}`}`
            : baseId || `request-${index}`,
          usedIds,
        )
        const request = mapRequest(
          resource,
          requestId,
          method,
          warnFor(resource),
        )
        usedIds.add(requestId)
        items.push({
          type: "request",
          data: {
            ...request,
            ...descriptionFields(resource.description),
            ...scriptFields.get(resource),
          },
        })
      }
    }
    return items
  }

  warnContainer(workspace)
  const items = mapItems(workspaceId, "")
  for (const resource of resources) {
    const type = stringValue(resource._type)
    if (EXPECTED_RESOURCES.has(type) || reached.has(resource)) continue
    // Exports usually contain these two even when they are empty.
    if (type === "cookie_jar" && !hasEntries(resource.cookies)) continue
    if (type === "api_spec" && !stringValue(resource.contents).trim()) continue
    warnFor(resource)(
      "unsupported-item",
      "type",
      ["request", "request_group", "folder"].includes(type)
        ? "The item is in a cyclic or missing folder and was skipped."
        : `${Object.hasOwn(RESOURCE_LABELS, type) ? RESOURCE_LABELS[type] : "Items of this type"} are unsupported and were skipped.`,
    )
  }

  const name = stringValue(workspace.name) || "insomnia-import"
  return {
    collection: {
      id: slugify(name) || "insomnia-import",
      name,
      items,
    },
    ...descriptionFields(workspace.description),
    environments: mapEnvironments(resources, workspaceId, warnFor),
    ...(warnings.length ? { warnings } : {}),
  }
}
