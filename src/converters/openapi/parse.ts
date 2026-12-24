import type { Normalized } from "./map"
import { isMapping, localReferenceResolver, resolveSpecRefs } from "./refs"
import { parseJsonOrYaml } from "../shared"

function resolveServerUrl(
  template: string,
  variables: unknown,
  documentUrl: string,
): string {
  const document = new URL(documentUrl)
  // A placeholder can hold the scheme or the leading slash, so classify the
  // URL with its defaults filled in, then resolve the template itself.
  const url = template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const variable =
      isMapping(variables) && Object.hasOwn(variables, name)
        ? variables[name]
        : undefined
    return isMapping(variable) && variable.default !== undefined
      ? String(variable.default)
      : name
  })
  if (/^[a-z][a-z\d+.-]*:/i.test(url)) return template
  if (url.startsWith("//")) return document.protocol + template
  if (!URL.canParse(template, documentUrl)) return template
  const resolved =
    template.startsWith("{") && url.startsWith("/")
      ? document.origin + template
      : new URL(template || "/", document).href
          // Restore the placeholders, but not braces the document encoded itself.
          .replace(/%7B(.*?)%7D/gi, (encoded, name: string) =>
            template.includes(`{${name}}`) ? `{${name}}` : encoded,
          )
  return resolved.replace(/^([^?#]*?)\/+(?=[?#]|$)/, "$1")
}

function resolveServers(servers: unknown, documentUrl: string): unknown {
  if (!Array.isArray(servers) || servers.length === 0)
    return [{ url: new URL(documentUrl).origin }]
  return servers.map((server) => {
    if (!isMapping(server) || typeof server.url !== "string") return server
    const url = resolveServerUrl(server.url, server.variables, documentUrl)
    // The mapper sets base_url only for a server without variables.
    const { variables, ...fixed } = server
    return /\{\w+\}/.test(url)
      ? { ...fixed, variables, url }
      : { ...fixed, url }
  })
}

export function parseSpec(
  spec: string | object,
  documentUrl?: string,
): Normalized {
  let doc: unknown
  if (typeof spec === "string") {
    try {
      doc = parseJsonOrYaml(spec)
    } catch (eYaml) {
      const msg = eYaml instanceof Error ? eYaml.message : String(eYaml)
      throw new Error(
        `converters.openapi.import: failed to parse spec (not valid JSON or YAML): ${msg}`,
        { cause: eYaml },
      )
    }
  } else {
    doc = spec
  }

  if (typeof doc !== "object" || doc === null || Array.isArray(doc)) {
    throw new Error("converters.openapi.import: spec root must be a mapping")
  }
  const root = doc as Record<string, unknown>

  const openapi = root.openapi
  if (typeof openapi !== "string") {
    throw new Error('converters.openapi.import: missing "openapi" field')
  }
  if (!/^3\.[01]\.(?:0|[1-9]\d*)$/.test(openapi)) {
    throw new Error(
      `converters.openapi.import: unsupported openapi version "${openapi}", expected 3.0.x or 3.1.x`,
    )
  }

  const paths = root.paths
  const version31 = openapi.startsWith("3.1.")
  if (
    !isMapping(paths) &&
    !(
      version31 &&
      paths === undefined &&
      (isMapping(root.webhooks) || isMapping(root.components))
    )
  ) {
    throw new Error('converters.openapi.import: missing or invalid "paths"')
  }

  const resolved = version31
    ? root
    : (resolveSpecRefs(root) as Record<string, unknown>)

  return {
    openapi,
    info: resolved.info as Normalized["info"],
    servers: documentUrl
      ? resolveServers(resolved.servers, documentUrl)
      : resolved.servers,
    paths: (resolved.paths ?? {}) as Record<string, unknown>,
    security: resolved.security,
    components: resolved.components as Normalized["components"],
    ...(version31
      ? { resolveRef: localReferenceResolver(root), webhooks: root.webhooks }
      : {}),
  }
}
