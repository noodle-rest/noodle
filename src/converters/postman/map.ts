import type { Collection } from "postman-collection"
import type {
  Item,
  ItemGroup,
  Header,
  QueryParam,
  BodyMember,
  AuthMember,
  FormParam,
  PropertyList,
  Variable,
} from "postman-collection"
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
  slugify,
  METHOD_UPPER,
  setOwn,
  type FieldWarn,
} from "../shared"
import { parsePathToken } from "../../requests/pathParams"
import { defaultOAuth1Auth, defaultOAuth2Auth } from "../../auth/defaults"
import { isValidVariableName } from "../../variableReference"

type PostmanWarning = ScriptImportWarning | UnsupportedImportWarning

const AUTH_LABELS: Record<string, string> = {
  digest: "Digest",
  hawk: "Hawk",
  edgegrid: "Akamai EdgeGrid",
  asap: "ASAP",
  jwt: "JWT Bearer",
}

// Settings of supported auth types that have no Noodle field.
const LOST_AUTH_SETTINGS: Record<string, string[]> = {
  awsv4: ["addAuthDataToQuery"],
  oauth1: ["addEmptyParamsToSign", "disableHeaderEncoding"],
  oauth2: [
    "accessToken",
    "state",
    "code_verifier",
    "authRequestParams",
    "tokenRequestParams",
    "refreshRequestParams",
  ],
}

const BEHAVIOR_SETTINGS = new Set([
  "strictSSL",
  "followRedirects",
  "maxRedirects",
  "followOriginalHttpMethod",
  "followAuthorizationHeader",
  "removeRefererHeaderOnRedirect",
  "disableBodyPruning",
  "disableUrlEncoding",
  "disabledSystemHeaders",
  "disableCookies",
  "insecureHTTPParser",
  "protocolVersion",
  "tlsPreferServerCiphers",
  "tlsDisabledProtocols",
  "tlsCipherSelection",
])

function warnBehavior(
  behavior: Record<string, unknown> | undefined,
  mapped: string[],
  warn: FieldWarn,
): void {
  const names = Object.entries(behavior ?? {}).flatMap(([name, value]) => {
    const unset =
      value === null ||
      value === undefined ||
      // These two are on by default, so only they mean something when off.
      (value === false && name !== "strictSSL" && name !== "followRedirects") ||
      (typeof value === "object" && Object.keys(value).length === 0)
    if (unset || mapped.includes(name)) return []
    return [BEHAVIOR_SETTINGS.has(name) ? name : "other"]
  })
  if (names.length)
    warn(
      "unsupported-setting",
      "protocolProfileBehavior",
      `Settings were not imported: ${[...new Set(names)].join(", ")}.`,
    )
}

export function convertTpl(s: string): string {
  return s.replace(/\{\{([^{}]*)\}\}/g, (placeholder, name: string) => {
    if (!isValidVariableName(name)) {
      throw new Error(
        `converters.postman.import: unsupported variable "${placeholder}"; expected {{WORD}}`,
      )
    }
    return `$${name}`
  })
}

function stripQuery(url: string): string {
  const queryIndex = url.indexOf("?")
  return queryIndex === -1 ? url : url.slice(0, queryIndex)
}

function extractAuthParams(
  auth: AuthMember | undefined,
): Map<string, string> | undefined {
  if (!auth) return undefined

  const params = new Map<string, string>()

  try {
    const raw = auth.parameters?.()
    if (raw) {
      const items = raw.all()
      if (items.length > 0) {
        for (const p of items) {
          params.set(p.key, String(p.value))
        }
      }
    }
  } catch {
    // ignore
  }

  return params.size > 0 ? params : undefined
}

function warnAuthSettings(
  type: string,
  params: Map<string, string> | undefined,
  warn: FieldWarn,
): void {
  const lost = Object.hasOwn(LOST_AUTH_SETTINGS, type)
    ? LOST_AUTH_SETTINGS[type]!
    : []
  const names = lost.filter((name) => {
    const value = params?.get(name)
    return value && !["false", "null", "undefined"].includes(value)
  })
  if (names.length)
    warn(
      "unsupported-auth",
      "auth",
      `Auth settings were not imported: ${names.join(", ")}.`,
    )
}

function mapAuth(
  auth: AuthMember | undefined,
  warn: FieldWarn,
  inheritWhenMissing = false,
): Auth {
  if (!auth) return inheritWhenMissing ? { type: "inherit" } : { type: "none" }
  const type = auth.type

  if (type === "noauth") return { type: "none" }
  if (type === "inherit") return { type: "inherit" }

  const params = extractAuthParams(auth)
  warnAuthSettings(type, params, warn)

  if (type === "bearer") {
    const token = params?.get("token") ?? params?.get("bearer") ?? ""
    return { type: "bearer", token: convertTpl(token) }
  }

  if (type === "basic") {
    return {
      type: "basic",
      user: convertTpl(params?.get("username") ?? ""),
      pass: convertTpl(params?.get("password") ?? ""),
    }
  }
  if (type === "ntlm") {
    return {
      type: "ntlm",
      username: convertTpl(params?.get("username") ?? ""),
      password: convertTpl(params?.get("password") ?? ""),
      domain: convertTpl(params?.get("domain") ?? ""),
      workstation: convertTpl(params?.get("workstation") ?? ""),
    }
  }

  if (type === "apikey") {
    const key = params?.get("key") ?? ""
    const value = params?.get("value") ?? ""
    const rawPlacement =
      params?.get("in") ?? params?.get("placement") ?? "header"
    return {
      type: "api_key" as const,
      key: convertTpl(key),
      value: convertTpl(value),
      placement: rawPlacement.includes("query") ? "query" : "header",
    }
  }
  if (type === "awsv4") {
    return {
      type: "aws_sigv4",
      access_key: convertTpl(params?.get("accessKey") ?? ""),
      secret_key: convertTpl(params?.get("secretKey") ?? ""),
      region: convertTpl(params?.get("region") ?? ""),
      service: convertTpl(params?.get("service") ?? ""),
      ...(params?.get("sessionToken")
        ? { session_token: convertTpl(params.get("sessionToken")!) }
        : {}),
    }
  }
  if (type === "oauth1") {
    const defaults = defaultOAuth1Auth()
    const signature =
      params?.get("signatureMethod") ?? defaults.signature_method
    const placementValue = params?.get("placement")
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
      warn(
        "unsupported-auth",
        "auth",
        `The OAuth 1.0 signature method is unsupported; ${defaults.signature_method} was set instead.`,
      )
    return {
      ...defaults,
      consumer_key: convertTpl(params?.get("consumerKey") ?? ""),
      consumer_secret: convertTpl(params?.get("consumerSecret") ?? ""),
      access_token: convertTpl(params?.get("token") ?? ""),
      access_token_secret: convertTpl(params?.get("tokenSecret") ?? ""),
      signature_method: supported
        ? (signature as typeof defaults.signature_method)
        : defaults.signature_method,
      private_key: convertTpl(params?.get("privateKey") ?? ""),
      private_key_type:
        params?.get("privateKeyType") === "file" ? "file" : "text",
      callback_url: convertTpl(params?.get("callbackUrl") ?? ""),
      verifier: convertTpl(params?.get("verifier") ?? ""),
      timestamp: convertTpl(params?.get("timestamp") ?? ""),
      nonce: convertTpl(params?.get("nonce") ?? ""),
      version: params?.get("version") ?? defaults.version,
      realm: convertTpl(params?.get("realm") ?? ""),
      placement:
        placementValue === "query" || placementValue === "body"
          ? placementValue
          : params?.get("addParamsToHeader") === "false"
            ? "query"
            : "header",
      include_body_hash: params?.get("includeBodyHash") === "true",
    }
  }
  if (type === "oauth2") {
    const defaults = defaultOAuth2Auth()
    const rawGrant = params?.get("grant_type") ?? params?.get("grantType")
    const grant_type =
      rawGrant === "client_credentials" ||
      rawGrant === "implicit" ||
      rawGrant === "password"
        ? rawGrant
        : "authorization_code"
    const challenge = params?.get("code_challenge_method")
    if (rawGrant === "authorization_code_with_pkce" && !challenge)
      warn(
        "unsupported-auth",
        "auth",
        "PKCE was not turned on. Enable it in the request's Auth tab.",
      )
    else if (
      rawGrant &&
      rawGrant !== grant_type &&
      rawGrant !== "authorization_code_with_pkce"
    )
      warn(
        "unsupported-auth",
        "auth",
        "The OAuth 2.0 grant type is unsupported; authorization code was set instead.",
      )
    return {
      ...defaults,
      grant_type,
      authorization_url: convertTpl(params?.get("authUrl") ?? ""),
      access_token_url: convertTpl(params?.get("accessTokenUrl") ?? ""),
      refresh_token_url: convertTpl(params?.get("refreshTokenUrl") ?? ""),
      client_id: convertTpl(params?.get("clientId") ?? ""),
      client_secret: convertTpl(params?.get("clientSecret") ?? ""),
      username: convertTpl(params?.get("username") ?? ""),
      password: convertTpl(params?.get("password") ?? ""),
      scope: convertTpl(params?.get("scope") ?? ""),
      audience: convertTpl(params?.get("audience") ?? ""),
      redirect_uri: convertTpl(
        params?.get("redirect_uri") ??
          params?.get("redirectUri") ??
          defaults.redirect_uri,
      ),
      pkce: challenge === "S256" || challenge === "plain",
      pkce_method: challenge === "plain" ? "plain" : "S256",
      credentials_placement:
        params?.get("client_authentication") === "basic" ||
        params?.get("client_authentication") === "header"
          ? "basic"
          : "body",
      token_placement:
        params?.get("addTokenTo") === "queryParams" ? "query" : "header",
      token_prefix: params?.get("headerPrefix") ?? defaults.token_prefix,
    }
  }

  warn(
    "unsupported-auth",
    "auth",
    `${Object.hasOwn(AUTH_LABELS, type) ? `${AUTH_LABELS[type]} auth` : "This auth type"} is unsupported; auth was set to none.`,
  )
  return { type: "none" }
}

function mapHeaders(
  headers: PropertyList<Header> | undefined,
  warn: FieldWarn,
): Record<string, KvEntry> {
  const out: Record<string, KvEntry> = {}
  if (!headers) return out
  let duplicate = false
  headers.each((h: Header) => {
    const key = h.key.trim()
    if (key !== "") {
      duplicate ||= Object.hasOwn(out, key)
      out[key] = { value: convertTpl(h.value ?? ""), enabled: !h.disabled }
    }
  })
  if (duplicate)
    warn(
      "unsupported-header",
      "header",
      "A header is listed more than once; only the last one was kept.",
    )
  return out
}

function mapParams(query: PropertyList<QueryParam> | undefined): ParamEntry[] {
  const out: ParamEntry[] = []
  if (!query) return out
  query.each((p: QueryParam) => {
    const key = p.key.trim()
    if (key !== "") {
      out.push({
        name: key,
        value: convertTpl(p.value ?? ""),
        enabled: !p.disabled,
      })
    }
  })
  return out
}

function mapBody(
  req: { body?: BodyMember },
  warn: FieldWarn,
  contentType?: string,
): {
  body?: string
  bodyType?: "json" | "xml" | "urlencoded" | "multipart" | "binary"
  formData?: FormEntry[]
  filePath?: string
} {
  const b = req.body
  if (!b) return {}

  const mode = b.mode
  if (b.disabled)
    warn(
      "unsupported-body",
      "body",
      "The body is disabled in Postman but active in Noodle.",
    )

  if (mode === "raw") {
    const raw = b.raw ?? ""
    const lang = b.options?.raw?.language
    const mimeType = contentType
      ? contentType.split(";", 1)[0]!.trim().toLowerCase()
      : undefined
    const isXmlContentType =
      mimeType === "application/xml" ||
      mimeType === "text/xml" ||
      mimeType?.endsWith("+xml") === true
    const bodyType =
      lang === "xml" || isXmlContentType
        ? ("xml" as const)
        : lang === undefined || lang === "json"
          ? ("json" as const)
          : undefined
    if (!bodyType && !contentType)
      warn(
        "unsupported-body",
        "body",
        "Noodle has no plain text body type. Set the Content-Type header by hand.",
      )
    return { body: convertTpl(raw), ...(bodyType ? { bodyType } : {}) }
  }

  if (mode === "urlencoded") {
    const formData: FormEntry[] = []
    if (b.urlencoded) {
      b.urlencoded.each(
        (e: { key: string; value: string; disabled?: boolean }) => {
          formData.push({
            name: e.key,
            value: convertTpl(e.value),
            enabled: !e.disabled,
            type: "text",
          })
        },
      )
    }
    return { bodyType: "urlencoded", formData }
  }

  if (mode === "formdata") {
    const formData: FormEntry[] = []
    if (b.formdata) {
      b.formdata.each((e: FormParam) => {
        const files = Array.isArray(e.src) ? e.src : [e.src]
        if (files.length > 1)
          warn(
            "unsupported-body",
            "body",
            "A form field has several files; only the first one was imported.",
          )
        if (e.contentType || e.fileName)
          warn(
            "unsupported-body",
            "body",
            "A form field sets its own content type or file name, which was not imported.",
          )
        formData.push({
          name: e.key,
          value: convertTpl(
            e.type === "file" ? (files[0] ?? e.value) : e.value,
          ),
          enabled: !e.disabled,
          type: e.type === "file" ? "file" : "text",
        })
      })
    }
    return { bodyType: "multipart", formData }
  }

  if (mode === "file") {
    if (b.file?.content)
      warn(
        "unsupported-body",
        "body",
        "The file content is stored in the export and was not imported. Save it to a file.",
      )
    return {
      bodyType: "binary",
      filePath: convertTpl(b.file?.src ?? ""),
    }
  }

  if (mode === "graphql")
    warn(
      "unsupported-body",
      "body",
      "GraphQL bodies are unsupported and were omitted. Add the query as a JSON body.",
    )
  return {}
}

function mapUrl(req: {
  url?: {
    getRaw?: () => string
    toString?: () => string
    getPath?: (unresolved?: boolean) => string
    query?: PropertyList<QueryParam>
  }
}): string {
  if (!req.url) return "$base_url"

  let raw = ""
  try {
    raw = typeof req.url.getRaw === "function" ? (req.url.getRaw() ?? "") : ""
  } catch {
    // ignore
  }
  if (raw) return convertTpl(stripQuery(raw))

  try {
    raw = typeof req.url.toString === "function" ? req.url.toString() : ""
  } catch {
    // ignore
  }
  if (!raw) return "$base_url"

  try {
    const resolvedPath = req.url.getPath?.()
    const unresolvedPath = req.url.getPath?.(true)
    if (
      typeof resolvedPath === "string" &&
      typeof unresolvedPath === "string" &&
      resolvedPath !== unresolvedPath
    ) {
      const pathIndex = raw.indexOf(resolvedPath)
      if (pathIndex !== -1) {
        raw =
          raw.slice(0, pathIndex) +
          unresolvedPath +
          raw.slice(pathIndex + resolvedPath.length)
      }
    }
  } catch {
    // Ignore incomplete Postman URL objects and use their serialized value.
  }

  if (raw) return convertTpl(stripQuery(raw))

  return "$base_url"
}

function uniqueId(candidate: string, usedIds: Set<string>): string {
  if (!usedIds.has(candidate)) return candidate
  let n = 2
  while (usedIds.has(`${candidate}-${n}`)) n++
  return `${candidate}-${n}`
}

function mapRequest(
  item: Item,
  parentPath: string,
  index: number,
  usedIds: Set<string>,
  method: Request["method"],
  warn: FieldWarn,
): Request {
  const req = item.request
  if (!req) {
    const id = uniqueId(`${parentPath}unknown-${index}`, usedIds)
    return {
      id,
      name: item.name,
      method: "GET",
      url: "$base_url",
      timeout: 0,
      headers: {},
      params: [],
    }
  }

  const url = mapUrl(req)

  let pathParams: ParamEntry[] | undefined
  const urlPath = req.url?.path
  if (urlPath && urlPath.length > 0) {
    const pathTokens: string[] = []
    const seen = new Set<string>()
    for (const seg of urlPath) {
      const name = parsePathToken(seg)
      if (name !== null) {
        if (!seen.has(name)) {
          seen.add(name)
          pathTokens.push(name)
        }
      }
    }

    if (pathTokens.length > 0) {
      const urlVariables = new Map<string, string>()
      try {
        const uv = req.url?.variables
        if (uv) {
          uv.each((v) => {
            urlVariables.set(v.key, convertTpl(v.value ?? ""))
          })
        }
      } catch {
        // ignore
      }
      pathParams = pathTokens.map((name) => ({
        name,
        value: urlVariables.get(name) ?? "",
        enabled: true,
      }))
    }
  }

  const headers = mapHeaders(
    req.headers as PropertyList<Header> | undefined,
    warn,
  )
  const params = mapParams(
    (req.url as { query?: PropertyList<QueryParam> })?.query,
  )
  const contentType = Object.entries(headers).find(
    ([name, entry]) => entry.enabled && name.toLowerCase() === "content-type",
  )?.[1].value
  const bodyMapping = mapBody(req as { body?: BodyMember }, warn, contentType)
  const auth = mapAuth(req.auth as AuthMember | undefined, warn, true)
  const behavior = item.protocolProfileBehavior
  const followRedirects = behavior?.followRedirects
  const maxRedirects = behavior?.maxRedirects

  const rawId = slugify(`${method}-${item.name}`)
  const id = uniqueId(`${parentPath}${rawId || `request-${index}`}`, usedIds)
  usedIds.add(id)

  return {
    id,
    name: item.name,
    method,
    url,
    timeout: 0,
    headers,
    params,
    pathParams,
    ...bodyMapping,
    auth,
    ...(typeof followRedirects === "boolean" ? { followRedirects } : {}),
    ...(typeof maxRedirects === "number" && maxRedirects >= 0
      ? { maxRedirects }
      : {}),
  }
}

async function mapEvents(
  item: Record<string, unknown>,
  path: string[],
  request: boolean,
  warnings: PostmanWarning[],
): Promise<ScriptFields> {
  const fields: ScriptFields = {}
  const events = Array.isArray(item.event) ? item.event : []
  for (const event of events) {
    const script = event?.script
    if (!script) continue
    const source =
      typeof script.exec === "string"
        ? script.exec
        : Array.isArray(script.exec) &&
            script.exec.every((line: unknown) => typeof line === "string")
          ? script.exec.join("\n")
          : undefined
    if (
      !source?.trim() &&
      !script.src &&
      (source !== undefined || script.exec === undefined)
    )
      continue
    const phase = typeof event.listen === "string" ? event.listen : "unknown"
    const target =
      phase === "prerequest"
        ? "pre"
        : phase === "test" && request
          ? "tests"
          : undefined
    const analysis =
      source !== undefined
        ? await scriptCompatibility(source, target ?? "tests")
        : undefined
    const duplicate =
      events.filter(
        (candidate) => candidate?.listen === phase && !candidate.disabled,
      ).length > 1
    if (
      target &&
      analysis?.compatible &&
      !script.src &&
      !script.packages &&
      !event.disabled &&
      !duplicate &&
      (!script.type || script.type === "text/javascript")
    ) {
      if (target === "tests") fields.tests = source
      else fields.scripts = { pre: source! }
    } else
      warnings.push(
        unconvertedScriptWarning(
          "postman",
          path,
          phase,
          analysis?.compatible ? undefined : analysis,
        ),
      )
  }
  return fields
}

// The library turns a description string into an object with "content".
const descriptionText = (value: unknown) =>
  (value as { content?: unknown } | null | undefined)?.content

function hasFieldDescriptions(request: Record<string, unknown> | undefined) {
  const url = request?.url as Record<string, unknown> | undefined
  const body = request?.body as Record<string, unknown> | undefined
  return [
    request?.header,
    url?.query,
    url?.variable,
    body?.urlencoded,
    body?.formdata,
  ].some(
    (fields) =>
      Array.isArray(fields) &&
      fields.some((field) =>
        hasDescription({ description: descriptionText(field?.description) }),
      ),
  )
}

// Fields the postman-collection objects do not keep.
type RawItem = { variable?: unknown; item?: RawItem[] } | null | undefined

type RawInfo = { description?: unknown } | undefined

const hasEntries = (value: unknown) => Array.isArray(value) && value.length > 0

async function mapItems(
  items: PropertyList<Item | ItemGroup> | undefined,
  rawItems: RawItem[] | undefined,
  parentPath: string,
  usedIds: Set<string>,
  parentNames: string[],
  warnings: PostmanWarning[],
): Promise<CollectionItem[]> {
  if (!items) return []
  const result: CollectionItem[] = []
  // The library drops null items.
  const keptItems = Array.isArray(rawItems)
    ? rawItems.filter((entry) => entry != null)
    : []
  let idx = 0

  for (const item of items.all()) {
    idx++
    const names = [...parentNames, item.name || `item-${idx}`]
    const warn = fieldWarner("postman", names, warnings)
    const methodName =
      "items" in item ? "" : (item.request?.method ?? "").trim().toLowerCase()
    const method = methodName ? METHOD_UPPER[methodName] : "GET"
    if (!method) {
      warn(
        "unsupported-method",
        "method",
        "Noodle cannot send this method. The request was skipped.",
      )
      continue
    }
    const json = item.toJSON()
    const fields = await mapEvents(json, names, !("items" in item), warnings)
    const raw = keptItems[idx - 1]
    if (hasEntries(raw?.variable))
      warn(
        "unsupported-variable",
        "variable",
        "Variables on a folder or request were not imported. Add them to an environment.",
      )
    warnBehavior(
      item.protocolProfileBehavior as Record<string, unknown> | undefined,
      "items" in item ? [] : ["followRedirects", "maxRedirects"],
      warn,
    )

    if ("items" in item) {
      const itemGroup = item as ItemGroup
      const name = itemGroup.name
      const rawFolderId = slugify(name) || `folder-${idx}`
      const folderId = uniqueId(rawFolderId, usedIds)
      usedIds.add(folderId)
      const path = `${parentPath}${folderId}/`

      const auth = itemGroup.auth
      const overrides = auth ? { auth: mapAuth(auth, warn) } : undefined

      result.push({
        type: "folder",
        data: {
          id: folderId,
          name,
          path: path.slice(0, -1),
          ...descriptionFields(descriptionText(json.description)),
          overrides,
          ...fields,
          children: await mapItems(
            itemGroup.items,
            raw?.item,
            path,
            usedIds,
            names,
            warnings,
          ),
        },
      })
    } else {
      const { request, response } = json as {
        request?: Record<string, unknown>
        response?: unknown[]
      }
      for (const field of ["proxy", "certificate"])
        if (request?.[field])
          warn(
            "unsupported-setting",
            field,
            `The request's own ${field} was not imported. Set it in the collection settings.`,
          )
      if (response?.length)
        warn(
          "unsupported-example",
          "response",
          `${response.length} saved example${response.length === 1 ? " was" : "s were"} not imported.`,
        )
      if (hasFieldDescriptions(request))
        warn(
          "unsupported-description",
          "description",
          FIELD_DESCRIPTIONS_MESSAGE,
        )
      const requestText = descriptionFields(
        descriptionText(request?.description),
      )
      result.push({
        type: "request",
        data: {
          ...mapRequest(item as Item, parentPath, idx, usedIds, method, warn),
          // Older exports keep it on the item instead of the request.
          ...(requestText.description
            ? requestText
            : descriptionFields(descriptionText(json.description))),
          ...fields,
        },
      })
    }
  }

  return result
}

export async function mapCollection(
  col: Collection,
  raw?: RawItem,
): Promise<ImportResult<PostmanWarning>> {
  const name = col.name || "postman-import"
  const collectionId = slugify(name)
  const warnings: PostmanWarning[] = []
  const warn = fieldWarner("postman", [name], warnings)
  const collectionJson = col.toJSON()
  const fields = await mapEvents(collectionJson, [name], false, warnings)
  const rootItems = await mapItems(
    col.items,
    raw?.item,
    "",
    new Set<string>(),
    [name],
    warnings,
  )

  const envVars: Record<string, string> = {}
  try {
    col.variables.each((v: Variable) => {
      setOwn(envVars, v.key, v.value ?? "")
      const warnVariable = fieldWarner("postman", [name, v.key], warnings)
      if (v.disabled)
        warnVariable(
          "unsupported-variable",
          "variable",
          "The variable is disabled in Postman but active in Noodle.",
        )
      if (typeof v.value === "string" && v.value.includes("{{"))
        warnVariable(
          "unsupported-variable",
          "variable",
          "The value refers to another variable, which Noodle does not resolve. Enter the full value.",
        )
    })
  } catch {
    // no collection variables
  }

  const environments: Environment[] = []
  if (Object.keys(envVars).length > 0) {
    environments.push({ name: "default", vars: envVars })
  }

  const auth = mapAuth(col.auth as AuthMember | undefined, warn)
  warnBehavior(col.protocolProfileBehavior, [], warn)
  return {
    collection: {
      id: collectionId,
      name,
      items: rootItems,
      ...fields,
      ...(auth.type !== "none" && auth.type !== "inherit" ? { auth } : {}),
    },
    ...descriptionFields(
      descriptionText((collectionJson.info as RawInfo)?.description),
    ),
    environments,
    ...(warnings.length ? { warnings } : {}),
  }
}
