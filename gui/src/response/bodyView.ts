import type { SendResult } from "../backend/noodle"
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
  /** The text to show without a preview: formatted, or as it came. */
  text?: string
  /** What the switch shows instead, when there is something else. */
  other?: "raw" | "formatted" | "list" | "preview" | "hide preview"
}

type Response = NonNullable<SendResult["response"]>
/** What the views of a body need; the history does not save the rest. */
export type ShownResponse = Pick<
  Response,
  "body" | "headers" | "events" | "file"
>

export function bodyView(
  response: (ShownResponse & Pick<Response, "size">) | undefined,
  /** The formatted text, when it differs from the body. */
  formatted?: string,
  /** Whether the user chose the preview, the list, or the formatted text of this request. */
  chosen?: boolean,
): BodyView {
  if (!response) return { preview: false }
  const kind = response.file?.preview
  const text = response.body
  if (!kind) {
    if (text && isStream(response.headers)) {
      const list = chosen ?? true
      return { preview: false, list, text, other: list ? "raw" : "list" }
    }
    if (formatted === undefined) return { preview: false, text }
    return (chosen ?? true)
      ? { preview: false, text: formatted, other: "raw" }
      : { preview: false, text, other: "formatted" }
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

/** What the switch does, on its button and in the command palette. */
export const SWITCH_LABELS = {
  raw: "Show raw response",
  formatted: "Show formatted response",
  list: "Show response as a list",
  preview: "Show response preview",
  "hide preview": "Hide response preview",
} satisfies Record<NonNullable<BodyView["other"]>, string>
