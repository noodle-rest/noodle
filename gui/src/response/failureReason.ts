/** Where a request can use a variable, by the start of its field in noodle. */
const PLACES: Record<string, string> = {
  url: "The URL",
  headers: "A header",
  params: "A parameter",
  pathParams: "A path parameter",
  auth: "Auth",
  body: "The body",
  formData: "The form",
  filePath: "The path of the file",
  assertions: "An assertion",
}

/** What went wrong with a request, from the message of noodle. */
export function failureOf(error: string): {
  title: string
  /** The code of a failed connection. */
  code?: string
  /** The variable without a value, and what uses it. */
  missing?: { name: string; place: string }
} {
  const [, name, field] =
    /^unresolved variable "([^"]+)" in (\w+)/.exec(error) ?? []
  if (name)
    return {
      title: `${name} has no value`,
      missing: { name, place: PLACES[field!] ?? "The request" },
    }
  const [, reason = error, code] =
    /^fetch failed: (.+) \(([A-Z][A-Z0-9_]+)\)$/.exec(error) ?? []
  return { title: reason[0]?.toUpperCase() + reason.slice(1), code }
}
