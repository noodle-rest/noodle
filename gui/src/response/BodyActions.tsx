import {
  Check,
  ClipboardList,
  CodeXml,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  List,
  Search,
  WandSparkles,
} from "lucide-react"
import type { ReactNode } from "react"
import type { ActionName } from "../keyboard/keys"
import { SWITCH_LABELS, type BodyView, type ShownResponse } from "./bodyView"
import type { TabText } from "./tabText"

export interface ResponseActions {
  view: BodyView
  /** Whether the body is that of a request, in the history. */
  isRequest?: boolean
  /** Where the file was saved. */
  saved?: string
  /** What the open tab shows, except for the body. */
  tab?: TabText
  /** What was copied last from the open tab of this response. */
  copied?: ActionName
  run: Record<
    "save" | "open" | "copy" | "copyDetails" | "switchView" | "copyTab",
    () => void
  >
  withKey: (label: string, name: ActionName) => string
}

const SWITCH_ICONS = {
  raw: CodeXml,
  formatted: WandSparkles,
  list: List,
  preview: Eye,
  "hide preview": EyeOff,
}

type ActionButton = (
  name: ActionName,
  label: string,
  Icon: typeof Copy,
  onClick: () => void,
  title?: string,
) => ReactNode

const actionButton =
  ({ copied, withKey }: ResponseActions): ActionButton =>
  (name, label, Icon, onClick, title = label) => (
    <button
      // In the form of a dialog, it would submit.
      type="button"
      className="icon-button"
      data-action={name}
      aria-label={copied === name ? "Copied" : label}
      title={copied === name ? "Copied" : withKey(title, name)}
      onClick={onClick}
    >
      {copied === name ? <Check size={14} /> : <Icon size={14} />}
    </button>
  )

/** The button of the other tabs, unless they are empty. */
export function TabActions({ actions }: { actions: ResponseActions }) {
  const { tab, run } = actions
  if (!tab) return null
  return (
    <div className="toolbar">
      {actionButton(actions)(
        "response_copy_body",
        `Copy ${tab.what}`,
        Copy,
        run.copyTab,
      )}
    </div>
  )
}

/** The buttons over the end of a response body, like those of a request. */
export function BodyActions({
  response,
  actions,
  onSearch,
  children,
}: {
  response: ShownResponse
  actions: ResponseActions
  /** For a button that searches the text, where no footer has one. */
  onSearch?: () => void
  /** What this kind of body has before them. */
  children?: ReactNode
}) {
  const { file } = response
  const { view, saved, run } = actions
  const button = actionButton(actions)
  return (
    <div className="toolbar">
      {children}
      {onSearch && button("response_query", "Search body", Search, onSearch)}
      {view.other &&
        button(
          "response_body_view",
          actions.isRequest
            ? SWITCH_LABELS[view.other].replace("response", "request")
            : SWITCH_LABELS[view.other],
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
