import { BookText, FileInput, FileOutput, FlaskConical } from "lucide-react"
import type { ScriptFields } from "../../../src/schema"
import { scriptPhase, scriptText } from "../../../src/scriptAuthoring"
import type { FolderFieldKind } from "../../../src/ui/editMode"
import { headersToRows, rowsToHeaders } from "../components/rows"
import { RowsEditor } from "../components/RowsEditor"
import { Setting } from "../components/controls"
import { Filled, Tabs } from "../components/Tabs"
import { YamlEditor, YamlHead, type YamlView } from "../editor/YamlEditor"
import { AuthTab } from "../requests/AuthTab"
import { ScriptTab } from "../requests/ScriptTab"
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
  ["Documentation", BookText],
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
}: {
  folders: Folders
  dir: string
  variables?: string[]
  /** Of the whole collection. */
  requestIds: string[]
  activity: ActivityProps
  yaml: YamlView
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
      <YamlHead yaml={yaml}>
        <Tabs
          tabs={FOLDER_TABS.filter((name) =>
            tabs.includes(FOLDER_TAB_KINDS[name]),
          )}
          more={{
            tabs: OPTIONAL_TABS,
            jump: "o",
            label: "Add a script or documentation",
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
            Documentation: !!draft.description?.trim() && <Filled />,
          }}
        />
      </YamlHead>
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
          inherits="Uses the auth of its parent folder or collection."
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
          {...{ edit, dir, variables, requestIds }}
        />
      )}
    </section>
  )
}
