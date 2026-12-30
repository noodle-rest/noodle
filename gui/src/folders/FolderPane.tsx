import { ExternalLink, FileInput, FileOutput, FlaskConical } from "lucide-react"
import type { ScriptFields } from "../../../src/schema"
import { scriptPhase, scriptText } from "../../../src/scriptAuthoring"
import type { FolderFieldKind } from "../../../src/ui/editMode"
import { headersToRows, rowsToHeaders } from "../components/rows"
import { RowsEditor } from "../components/RowsEditor"
import { Setting, TagsField } from "../components/controls"
import { Filled, Tabs } from "../components/Tabs"
import { paneMenu, type DocumentationView } from "../editor/paneMenu"
import { YamlEditor, type YamlView } from "../editor/YamlEditor"
import { AuthTab, type Inherits } from "../requests/AuthTab"
import { ScriptTab } from "../requests/ScriptTab"
import type { Token } from "../requests/useToken"
import { DocumentationTab } from "../requests/DocumentationTab"
import { Activity, type ActivityProps } from "./Activity"
import type { Folders } from "./useFolders"

/** The tabs with their names in the terminal app, which reopens them too. */
export const FOLDER_TAB_KINDS = {
  General: "meta",
  Headers: "headers",
  Auth: "auth",
  "Pre Script": "preScript",
  "Post Script": "postScript",
  Tests: "tests",
  Documentation: "documentation",
  Activity: "activity",
} as const satisfies Record<string, FolderFieldKind>
export type FolderTab = keyof typeof FOLDER_TAB_KINDS
export const FOLDER_TABS = Object.keys(FOLDER_TAB_KINDS) as FolderTab[]
export const FOLDER_JUMPS: Record<FolderTab, string> = {
  General: "m",
  Headers: "h",
  Auth: "a",
  "Pre Script": "d",
  "Post Script": "f",
  Tests: "j",
  Documentation: "w",
  Activity: "y",
}
const OPTIONAL_TABS = [
  ["Pre Script", FileInput],
  ["Post Script", FileOutput],
  ["Tests", FlaskConical],
] as const

export const folderTab = ({ tab }: Pick<Folders, "tab">): FolderTab =>
  FOLDER_TABS.find((name) => FOLDER_TAB_KINDS[name] === tab) ?? "General"

const filled = (fields: ScriptFields, phase: "pre" | "post" | "tests") =>
  !!scriptText(fields, phase).trim() && <Filled />

export function FolderPane({
  folders,
  dir,
  variables,
  requestIds,
  activity,
  yaml,
  docs,
  inherits,
  token,
  onOpenInEditor,
}: {
  folders: Folders
  dir: string
  variables?: string[]
  /** Of the whole collection. */
  requestIds: string[]
  activity: ActivityProps
  yaml: YamlView
  docs: DocumentationView
  inherits: Inherits
  /** Of an OAuth 2 auth, also an inherited one. */
  token?: Token
  onOpenInEditor: (path: string) => void
}) {
  const { edit, openTab, tabs } = folders
  const { draft, folder } = folders.current!
  const tab = folderTab(folders)
  const phase = scriptPhase(FOLDER_TAB_KINDS[tab])
  return (
    <section
      className="pane"
      data-pane="request"
      aria-label="Folder"
      tabIndex={-1}
    >
      <Tabs
        tabs={FOLDER_TABS.filter(
          (name) =>
            // It opens from the menu, like the YAML.
            name !== "Documentation" && tabs.includes(FOLDER_TAB_KINDS[name]),
        )}
        more={{
          tabs: OPTIONAL_TABS,
          ...paneMenu(yaml, docs),
        }}
        jumps={FOLDER_JUMPS}
        value={tab}
        onChange={(name) => openTab(FOLDER_TAB_KINDS[name])}
        badges={{
          Headers:
            Object.values(draft.headers).filter(({ enabled }) => enabled)
              .length || undefined,
          Auth: draft.auth.type !== "inherit" && <Filled />,
          "Pre Script": filled(draft, "pre"),
          "Post Script": filled(draft, "post"),
          Tests: filled(draft, "tests"),
        }}
      />
      {yaml.isOpen ? (
        <YamlEditor kind="folder" {...{ yaml, dir, variables }} />
      ) : tab === "General" ? (
        <div className="settings table">
          <Setting field="name" label="Name">
            {(field) => (
              <input
                {...field}
                className="field"
                placeholder="Folder name"
                value={draft.name}
                onChange={(event) => edit({ name: event.target.value })}
              />
            )}
          </Setting>
          <Setting
            field="tags"
            label="Tags"
            help="Also apply to every request inside"
          >
            {({ id }) => (
              <TagsField
                id={id}
                tags={draft.tags ?? []}
                onChange={(tags) =>
                  edit({ tags: tags.length ? tags : undefined })
                }
              />
            )}
          </Setting>
          <Setting
            label="Location"
            help="The folder on disk, which a new name does not change"
          >
            {() => (
              <div className="place">
                <span>{draft.path}</span>
                <button
                  className="btn"
                  onClick={() => onOpenInEditor(draft.path)}
                >
                  <ExternalLink size={14} />
                  Open in editor
                </button>
              </div>
            )}
          </Setting>
        </div>
      ) : tab === "Documentation" ? (
        <DocumentationTab
          value={draft.description}
          onChange={(description) => edit({ description })}
        />
      ) : tab === "Headers" ? (
        <RowsEditor
          nouns="header"
          uniqueNames
          variables={variables}
          rows={headersToRows(draft.headers)}
          onChange={(rows) => edit({ headers: rowsToHeaders(rows) })}
        />
      ) : tab === "Auth" ? (
        <AuthTab
          auth={draft.auth}
          savedAuth={folder.auth}
          inherits={inherits}
          token={token}
          variables={variables}
          onChange={(auth) => edit({ auth })}
        />
      ) : tab === "Activity" ? (
        <Activity
          // Never the results of another environment while its own load.
          key={activity.environment}
          path={draft.path}
          {...activity}
        />
      ) : (
        <ScriptTab
          key={phase}
          owner="folder"
          id={draft.path}
          phase={phase!}
          fields={draft}
          {...{ edit, dir, variables, requestIds, onOpenInEditor }}
        />
      )}
    </section>
  )
}
