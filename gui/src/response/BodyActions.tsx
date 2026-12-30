import {
  Braces,
  Check,
  ClipboardList,
  CodeXml,
  Cookie,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Funnel,
  List,
  ListCollapse,
  Search,
  WandSparkles,
} from "lucide-react"
import { useRef, type ReactNode } from "react"
import type { ActionName } from "../keyboard/keys"
import type { OpenChecks } from "./checkValue"
import { BodyFilter, matchCount } from "./BodyFilter"
import { SWITCH_LABELS, type BodyView, type ShownResponse } from "./bodyView"
import type { TabText } from "./tabText"
import type { BodyQuery } from "./useJsonPath"

export interface ResponseActions {
  view: BodyView
  /** The filter of a JSON text. */
  query?: BodyQuery
  /** Whether the body is that of a request, in the history. */
  isRequest?: boolean
  /** Where the file was saved. */
  saved?: string
  /** What the open tab shows, except for the body. */
  tab?: TabText
  /** Opens what the value at the cursor offers, when it can be checked. */
  check?: OpenChecks
  /** The buttons that every tab has, where the response is part of something else. */
  before?: ReactNode
  /** What was copied last from the open tab of this response. */
  copied?: ActionName
  run: Record<
    "save" | "open" | "copy" | "copyDetails" | "switchView" | "copyTab",
    () => void
  > & {
    /** Nothing in Visual, or while a filter result shows. */
    switchFormat?: () => void
  }
  withKey: (label: string, name: ActionName) => string
}

const SWITCH_ICONS = {
  source: Braces,
  visual: ListCollapse,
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
  /** Without it, the button is disabled. */
  onClick: (() => void) | undefined,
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
      disabled={!onClick}
      onClick={onClick}
    >
      {copied === name ? <Check size={14} /> : <Icon size={14} />}
    </button>
  )

/** The button of the other tabs, unless they are empty; that of the cookies also opens the jar. */
export function TabActions({
  actions,
  onOpenJar,
}: {
  actions: ResponseActions
  onOpenJar?: () => void
}) {
  const { tab, run, before } = actions
  if (!tab && !before) return null
  const button = actionButton(actions)
  return (
    <div className="toolbar">
      {before}
      {onOpenJar &&
        button("cookie_jar_open", "Open the cookie jar", Cookie, onOpenJar)}
      {tab &&
        button("response_copy_body", `Copy ${tab.what}`, Copy, run.copyTab)}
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
  /** For a button that searches a text without JSONPath, where no footer has one. */
  onSearch?: () => void
  /** What this kind of body has before them. */
  children?: ReactNode
}) {
  const { file } = response
  const { view, query, saved, run } = actions
  const button = actionButton(actions)
  const toolbar = useRef<HTMLDivElement>(null)
  const focusText = () =>
    toolbar
      .current!.parentElement!.querySelector<HTMLElement>(".cm-content")
      ?.focus()
  const switchButton = (
    name: ActionName,
    to: BodyView["other" | "format"],
    onClick: (() => void) | undefined,
  ) =>
    to &&
    button(
      name,
      actions.isRequest
        ? SWITCH_LABELS[to].replace("response", "request")
        : SWITCH_LABELS[to],
      SWITCH_ICONS[to],
      onClick,
      onClick
        ? undefined
        : `Raw or formatted: ${view.visual ? "only in the source" : "not for a filter result"}`,
    )
  return (
    <div className="toolbar" ref={toolbar}>
      {children}
      {actions.before}
      {query?.path !== undefined ? (
        <BodyFilter
          label="Filter with JSONPath"
          placeholder="$.data.items[*].id"
          Icon={Funnel}
          value={query.path}
          onChange={query.setPath}
          onLeave={focusText}
          onClose={() => {
            query.setPath(undefined)
            focusText()
          }}
        >
          {query.error ? (
            <span className="invalid">{query.error}</span>
          ) : (
            query.matches !== undefined && matchCount(query.matches)
          )}
        </BodyFilter>
      ) : (
        query &&
        button("response_query", "Filter with JSONPath", Funnel, () =>
          query.setPath(""),
        )
      )}
      {!query &&
        onSearch &&
        button("response_query", "Search body", Search, onSearch)}
      {switchButton("response_body_view", view.other, run.switchView)}
      {switchButton("editor_format", view.format, run.switchFormat)}
      {!file?.copyError &&
        button(
          "response_copy_body",
          query?.text !== undefined
            ? "Copy the result"
            : response.body
              ? "Copy body"
              : "Copy as base64",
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
