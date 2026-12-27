import type { SendResult } from "../backend/noodle"
import { bodyLanguage } from "./formatBody"
import { isStream } from "./stream"

/** Larger bodies wait until they are asked for, like in the terminal app. */
export const PREVIEW_LIMIT = 5 * 1024 * 1024

/** How the Body tab shows a response: as a picture or document, or as text. */
export interface BodyView {
  kind?: "image" | "pdf"
  /** Whether the preview shows, not the text or a note. */
  preview: boolean
  /** Whether the messages of a stream show as a list, not their text. */
  list?: boolean
  /** Whether JSON or XML shows as rows that open, not its text. */
  visual?: boolean
  /** The text to show without a preview: formatted, or as it came. */
  text?: string
  /** What the switch shows instead, when there is something else. */
  other?: "source" | "visual" | "raw" | "list" | "preview" | "hide preview"
  /** The other way to write the text, when there is one, also behind Visual. */
  format?: "raw" | "formatted"
}

type Response = NonNullable<SendResult["response"]>
/** What the views of a body need; the history does not save the rest. */
export type ShownResponse = Pick<
  Response,
  "body" | "headers" | "events" | "file"
>

export function bodyView(
  response: (ShownResponse & Pick<Response, "size">) | undefined,
  {
    formatted,
    chosen,
    raw,
    live,
  }: {
    /** The formatted text, when it differs from the body. */
    formatted?: string
    /** Whether the user chose the preview, the list, or the Visual view of this request, or its text. */
    chosen?: boolean
    /** Whether the user chose the text as it came. */
    raw?: boolean
    /** More of the body can arrive. */
    live?: boolean
  } = {},
): BodyView {
  if (!response) return { preview: false }
  const kind = response.file?.preview
  const text = response.body
  if (!kind) {
    if (text && isStream(response.headers)) {
      const list = chosen ?? true
      return { preview: false, list, text, other: list ? "raw" : "list" }
    }
    // Only a part of JSON or XML has no values yet.
    const hasVisual = !live && !!bodyLanguage(text, response.headers)
    const format = formatted !== undefined && {
      format: raw ? ("formatted" as const) : ("raw" as const),
    }
    if (hasVisual && chosen)
      return { preview: false, visual: true, text, other: "source", ...format }
    return {
      preview: false,
      text: raw ? text : (formatted ?? text),
      ...(hasVisual && { other: "visual" }),
      ...format,
    }
  }
  const isLarge = response.size > PREVIEW_LIMIT
  // An SVG also has a text.
  if (!text && !isLarge) return { kind, preview: true, text }
  const preview = chosen ?? !isLarge
  return {
    kind,
    preview,
    text,
    other: !preview ? "preview" : text ? "raw" : "hide preview",
  }
}

/** What the switches do, on their buttons and in the command palette. */
export const SWITCH_LABELS = {
  source: "Show response source",
  visual: "Show visual response",
  raw: "Show raw response",
  formatted: "Show formatted response",
  list: "Show response as a list",
  preview: "Show response preview",
  "hide preview": "Hide response preview",
} satisfies Record<NonNullable<BodyView["other" | "format"]>, string>

/** Whether a switch goes to the richer view, which is what `chosen` says. */
export const isRich = (other: BodyView["other"]) =>
  other === "visual" || other === "list" || other === "preview"
