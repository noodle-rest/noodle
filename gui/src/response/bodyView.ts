import type { SendResult } from "../backend/noodle"

/** Larger bodies wait until they are asked for, like in the terminal app. */
export const PREVIEW_LIMIT = 5 * 1024 * 1024

/** How the Body tab shows a response: as a picture or document, or as text. */
export interface BodyView {
  kind?: "image" | "pdf"
  shown: boolean
  /** Whether there is something else to show instead of the preview. */
  canSwitch: boolean
}

export function bodyView(
  response: SendResult["response"],
  /** Whether the user chose the preview of this request. */
  chosen?: boolean,
): BodyView {
  const kind = response?.file?.preview
  if (!response || !kind) return { shown: false, canSwitch: false }
  const isLarge = response.size > PREVIEW_LIMIT
  // An SVG also has a text.
  const canSwitch = !!response.body || isLarge
  return {
    kind,
    canSwitch,
    shown: canSwitch ? (chosen ?? !isLarge) : true,
  }
}
