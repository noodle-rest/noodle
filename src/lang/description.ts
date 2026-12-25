import * as yaml from "../yaml"

export function normalizeDescription(text: string): string | undefined {
  return text.replace(/\r\n?/g, "\n").trim() || undefined
}

export function parseDescription(
  value: unknown,
  prefix: "lang.parseRequest" | "lang.parseFolder",
): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== "string") {
    throw new Error(`${prefix}: "description" must be a string`)
  }
  return normalizeDescription(value)
}

export function serializeDescription(value: string | undefined): string {
  const description = normalizeDescription(value ?? "")
  if (!description) return ""
  // yaml.dump writes text with tabs as one quoted line, so build the block
  // here. Characters a block cannot hold still go through yaml.dump.
  if (
    !description.includes("\n") ||
    /[^\t\n\x20-\x7e\xa0-\u2027\u202a-\ud7ff\ue000-\ufefe\uff00-\ufffd\u{10000}-\u{10ffff}]/u.test(
      description,
    )
  )
    return yaml.dump({ description }, { lineWidth: -1 })
  return `description: |-\n${description.replace(/^(?=.)/gm, "  ")}\n`
}
