import { ownerOf } from "../repair/files"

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

/** Why nothing is sent before a file is fixed, by what it belongs to. */
const BROKEN = {
  folder: "Without it, the headers and auth of the folder would be missing.",
  settings: "It has the auth, proxy, and certificates of the collection.",
  request:
    "Noodle first has to update this older collection, which needs all of its files.",
}

/** What went wrong with a request, from the message of noodle. */
export function failureOf(error: string): {
  title: string
  /** The code of a failed connection. */
  code?: string
  /** The variable without a value, and what uses it. */
  missing?: { name: string; place: string }
  /** The file with a problem that the request needs, and why it does. */
  broken?: { file: string; reason: string }
} {
  const [, file] = /^(\S.*\.yml) has a problem$/.exec(error) ?? []
  if (file)
    return {
      title: error,
      broken: { file, reason: BROKEN[ownerOf(file).kind] },
    }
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
