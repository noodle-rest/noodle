import {
  Check,
  ClipboardList,
  CodeXml,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  WandSparkles,
} from "lucide-react"
import type { SendResult } from "../backend/noodle"
import type { ActionName } from "../keyboard/keys"
import { SWITCH_LABELS, type BodyView } from "./bodyView"

export interface ResponseActions {
  view: BodyView
  /** Where the file was saved. */
  saved?: string
  /** What was copied last from this response. */
  copied?: ActionName
  run: Record<
    "save" | "open" | "copy" | "copyDetails" | "switchView",
    () => void
  >
  withKey: (label: string, name: ActionName) => string
}

const SWITCH_ICONS = {
  raw: CodeXml,
  formatted: WandSparkles,
  preview: Eye,
  "hide preview": EyeOff,
}

/** The buttons over the end of a response body, like those of a request. */
export function BodyActions({
  response,
  actions: { view, saved, copied, run, withKey },
}: {
  response: NonNullable<SendResult["response"]>
  actions: ResponseActions
}) {
  const { file } = response
  const button = (
    name: ActionName,
    label: string,
    Icon: typeof Copy,
    onClick: () => void,
    title = label,
  ) => (
    <button
      className="icon-button"
      aria-label={copied === name ? "Copied" : label}
      title={copied === name ? "Copied" : withKey(title, name)}
      onClick={onClick}
    >
      {copied === name ? <Check size={14} /> : <Icon size={14} />}
    </button>
  )
  return (
    <div className="toolbar">
      {view.other &&
        button(
          "response_body_view",
          SWITCH_LABELS[view.other],
          SWITCH_ICONS[view.other],
          run.switchView,
        )}
      {!file?.copyError &&
        button(
          "response_copy_body",
          response.body ? "Copy body" : "Copy as base64",
          Copy,
          run.copy,
        )}
      {file?.details &&
        button(
          "response_copy_metadata",
          "Copy details",
          ClipboardList,
          run.copyDetails,
        )}
      {saved &&
        button(
          "response_open_file",
          "Open",
          ExternalLink,
          run.open,
          `Open ${saved}`,
        )}
      {file?.complete &&
        button(
          "response_save_file",
          "Save",
          Download,
          run.save,
          "Save to a file",
        )}
    </div>
  )
}
