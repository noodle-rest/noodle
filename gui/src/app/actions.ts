import {
  BookText,
  ChevronsDownUp,
  ChevronsUpDown,
  CodeXml,
  Copy,
  ExternalLink,
  FileCode,
  FilePlus,
  FolderPlus,
  GitCompare,
  PersonRunning,
  Pencil,
  Trash2,
  Undo2,
  type LucideIcon,
} from "lucide-react"
import type { Request } from "../../../src/schema"
import type { FolderFields } from "../backend/noodle"
import {
  scriptPhase,
  scriptText,
  withScript,
} from "../../../src/scriptAuthoring"
import { syncPathParamsWithUrl } from "../../../src/ui/urlParams"
import type { ActionName } from "../keyboard/keys"
import { selectedRow } from "../keyboard/navigation"
import { SETTINGS_FILE } from "../repair/files"
import { folderPaths } from "../requests/tree"
import type { AppState, DialogKind } from "./useAppState"

/** What each shortcut does, for the keyboard and the footer. */
export function appActions(app: AppState) {
  const {
    collection,
    switchEnvironment,
    environment,
    environments,
    inEditor,
    inSettings,
    inCollection,
    preferences,
    settings,
    discardAll,
    current,
    folder,
    folders,
    edit,
    send,
    unsaved,
    setDialog,
    setPicker,
    toggleSidebar,
    activePane,
    toggleFull,
    setJumping,
    requestTab,
    switchLayout,
    bodyText,
    searchPane,
    response,
    inBody,
    responseTab,
    responseActions,
    openEditor,
    ask,
    saveOpen,
    busy,
    cancel,
    dirty,
    folderBusy,
    openCollection,
    openJar,
    yaml,
    inRunner,
    repair,
  } = app
  const variableRow = () =>
    inEditor && activePane === "request" ? selectedRow() : null

  /** The button of the jar for an action: that of the selected cookie or its domain, or one below the list. */
  const jarButton = (name: ActionName) => {
    if (!inCollection || preferences.tab !== "Cookies") return null
    if (activePane !== "request") return null
    const button = `[data-action="${name}"]`
    const row = selectedRow()
    return (
      row?.querySelector<HTMLElement>(button) ??
      row
        ?.closest(".jar section")
        ?.querySelector<HTMLElement>(`h3 ${button}`) ??
      document.querySelector<HTMLElement>(
        `[data-pane="request"] > .toolbar ${button}`,
      )
    )
  }
  const inJar = (name: ActionName) => () => !!jarButton(name)
  const clickInJar = (name: ActionName) => () => jarButton(name)?.click()

  /** The button of the open result in the runner, which has no response of its own. */
  const runButton = (name: ActionName) =>
    inRunner
      ? document.querySelector<HTMLElement>(
          `[data-pane="response"]:not([inert]) [data-action="${name}"]`,
        )
      : null

  /** A button that is only there where its key works: of the value or the script that is selected. */
  const buttonOf = (pane: "request" | "response", name: ActionName) =>
    document.querySelector<HTMLElement>(
      `[data-pane="${pane}"]:not([inert]) [data-action="${name}"]`,
    )
  const valueButton = (name: ActionName) =>
    activePane === "response" ? buttonOf("response", name) : null

  /** The filter of the runner, unless the open result has the focus and one of its own. */
  const filterRun = () => {
    if (!inRunner || app.runner.tab === "Options") return null
    if (activePane === "response" && runButton("response_query")) return null
    return document.querySelector<HTMLElement>(".find .cm-content")
  }

  /** The place of a row among those that are part of the draft. */
  const namedIndex = (row: Element) =>
    [...row.parentElement!.querySelectorAll('[data-kept="true"]')].indexOf(row)
  /** The form field of a selected row; the row for a new one has none. */
  const formIndex = (row: Element) => {
    const { bodyType, formData = [] } = current!.draft
    if (requestTab !== "Body" || bodyType !== "multipart") return -1
    const index = namedIndex(row)
    return index < formData.length ? index : -1
  }
  const revertRow = (row: HTMLElement) => {
    const remove = row.querySelector<HTMLElement>(".remove:enabled")
    // The settings save each change, so there is nothing to go back to.
    if (inSettings || (!current && !folder)) return remove?.click()
    const { field } = row.dataset
    if (folder) {
      const phase = scriptPhase(field ?? "")
      if (phase)
        return folders.edit(
          withScript(folder.draft, phase, scriptText(folder.folder, phase)),
        )
      return field
        ? folders.edit({ [field]: folder.folder[field as keyof FolderFields] })
        : remove?.click()
    }
    const saved = current!.request
    if (field === "body") {
      const { body, bodyType, formData, filePath } = saved
      return edit({ body, bodyType, formData, filePath })
    }
    const phase = scriptPhase(field ?? "")
    if (phase)
      return edit(withScript(current!.draft, phase, scriptText(saved, phase)))
    if (field) return edit({ [field]: saved[field as keyof Request] })
    if (requestTab !== "Path") return remove?.click()
    const name = row.querySelector<HTMLInputElement>("input.mono")!.value
    const value = saved.pathParams?.find((it) => it.name === name)?.value ?? ""
    edit({
      pathParams: syncPathParamsWithUrl(
        current!.draft.pathParams ?? [],
        current!.draft.url,
      ).map((it) => (it.name === name ? { ...it, value } : it)),
    })
  }

  /** Where a key works, for those that do not work everywhere. */
  const works: Partial<Record<ActionName, (typing: boolean) => boolean>> = {
    cookie_new: inJar("cookie_new"),
    cookie_edit: inJar("cookie_edit"),
    cookie_copy: inJar("cookie_copy"),
    cookie_delete_domain: inJar("cookie_delete_domain"),
    cookie_delete: (typing) => !typing && inJar("cookie_delete")(),
    cookie_clear: inJar("cookie_clear"),
    env_save: () => inEditor,
    env_new: () => inEditor,
    env_clone: () => inEditor,
    env_delete: (typing) => inEditor && !typing,
    env_secret: () => !!variableRow(),
    env_reveal: () => !!variableRow(),
    request_new: () => !inEditor,
    folder_new: () => !inEditor,
    request_edit_overlay: () => !inEditor,
    request_edit_yaml: () => !!current || (!!folder && !inEditor),
    // The text of a file that noodle cannot read has no other row for it.
    request_delete: (typing) => (!typing || !!repair.current) && !inEditor,
    response_query: () =>
      !!filterRun() ||
      !!bodyText ||
      !!jarButton("response_query") ||
      !!runButton("response_query"),
    response_body_view: () =>
      (inBody && !!responseActions.view.other) ||
      !!runButton("response_body_view"),
    // It takes what the open tab of the response shows.
    response_copy_body: () =>
      inRunner
        ? !!runButton("response_copy_body")
        : responseTab === "Body" || !!responseActions.tab,
    response_save_file: () => !!response?.file?.complete,
    response_open_file: () => !!responseActions.saved,
    response_copy_metadata: () => !!response?.file?.details,
    response_value_copy: () => !!valueButton("response_value_copy"),
    response_value_save: () => !!valueButton("response_value_save"),
    script_open_external: () => !!buttonOf("request", "script_open_external"),
    script_execution_order: () =>
      !!buttonOf("request", "script_execution_order"),
    activity_export: () => app.hasActivity && activePane === "request",
    browse_delete: () =>
      (inSettings || activePane === "request") && !!selectedRow(),
    browse_toggle_form_type: () =>
      !!current &&
      activePane === "request" &&
      !!selectedRow() &&
      formIndex(selectedRow()!) >= 0,
    browse_revert_all: (typing) =>
      inEditor ? environments.dirty : !typing && dirty,
    global_undo_all: (typing) => !typing && !inEditor && unsaved.length > 0,
  }

  const run: Record<ActionName, (target: Element) => unknown> = {
    command_palette: () => setPicker("commands"),
    request_find: () => collection && setPicker("requests"),
    collection_switcher: () => setPicker("collections"),
    env_picker: () => collection && setPicker("environments"),
    env_cycle: () => {
      const names = collection?.environments.map(({ name }) => name) ?? []
      if (!names.length) return
      switchEnvironment(
        names[(names.indexOf(environment ?? "") + 1) % names.length],
      )
    },
    // A failed request offers it for the variable that has no value.
    env_editor: () => {
      const button = document.querySelector<HTMLElement>(
        '[data-pane="response"]:not([inert]) [data-action="env_editor"]',
      )
      if (button) button.click()
      else openEditor()
    },
    env_save: saveOpen,
    env_new: () => ask("new-environment"),
    env_clone: () => environments.current && ask("duplicate"),
    env_delete: () => environments.current && setDialog("delete"),
    env_secret: () => {
      const { rows } = environments.current!.draft
      const index = namedIndex(variableRow()!)
      environments.edit({
        rows: rows.map((row, i) =>
          i === index
            ? { ...row, type: row.type === "secret" ? "text" : "secret" }
            : row,
        ),
      })
    },
    env_reveal: () =>
      variableRow()!.querySelector<HTMLElement>(".eye:enabled")?.click(),
    theme_picker: () => setPicker("themes"),
    settings_open: () =>
      inSettings ? preferences.close() : preferences.open(),
    collection_settings_open: () => collection && openCollection(),
    help_toggle: () => setDialog("shortcuts"),
    runner_open: () => collection && app.openRunner(),
    request_send: () =>
      inRunner ? app.startOrStopRun() : busy ? cancel() : send(),
    request_save: () => !inEditor && saveOpen(),
    request_new: () => collection && setDialog("new-request"),
    folder_new: () => collection && setDialog("new-folder"),
    request_edit_overlay: () =>
      current && !busy && !yaml.problem && setDialog("edit"),
    request_edit_yaml: yaml.toggle,
    request_clone: () => current && !yaml.problem && setDialog("duplicate"),
    request_delete: () =>
      (repair.current
        ? repair.file !== SETTINGS_FILE
        : folder
          ? !folderBusy
          : current && !current.sending) && setDialog("delete"),
    // Only a JSON body, a script, and YAML have this button.
    editor_format: () =>
      activePane === "response" && runButton("editor_format")
        ? runButton("editor_format")!.click()
        : inBody
          ? responseActions.view.format && responseActions.run.switchFormat?.()
          : document
              .querySelector<HTMLElement>('[data-action="format"]')
              ?.click(),
    response_copy_body: () =>
      inRunner
        ? runButton("response_copy_body")?.click()
        : responseActions.tab
          ? responseActions.run.copyTab()
          : responseActions.run.copy(),
    response_body_view: () =>
      inRunner
        ? runButton("response_body_view")?.click()
        : responseActions.run.switchView(),
    response_save_file: responseActions.run.save,
    response_open_file: responseActions.run.open,
    response_copy_metadata: responseActions.run.copyDetails,
    response_value_copy: () => valueButton("response_value_copy")?.click(),
    response_value_save: () => valueButton("response_value_save")?.click(),
    script_open_external: () =>
      buttonOf("request", "script_open_external")?.click(),
    // The arrows go on from there, and Enter opens a script.
    script_execution_order: () =>
      buttonOf("request", "script_execution_order")?.focus(),
    response_query: () => {
      const ofRun = filterRun()
      if (ofRun) return ofRun.focus()
      const filter = jarButton("response_query") ?? runButton("response_query")
      if (!filter) return searchPane()
      // The open filter only gets the focus.
      filter.click()
      filter.focus()
    },
    cookie_jar_open: () => collection && openJar(),
    cookie_new: clickInJar("cookie_new"),
    cookie_edit: clickInJar("cookie_edit"),
    cookie_copy: clickInJar("cookie_copy"),
    cookie_delete_domain: clickInJar("cookie_delete_domain"),
    cookie_delete: clickInJar("cookie_delete"),
    cookie_clear: clickInJar("cookie_clear"),
    activity_export: app.exportActivity,
    browse_delete: () => revertRow(selectedRow()!),
    browse_toggle_form_type: () => {
      const index = formIndex(selectedRow()!)
      edit({
        formData: current!.draft.formData!.map((field, i) =>
          i === index
            ? { ...field, type: field.type === "file" ? "text" : "file" }
            : field,
        ),
      })
    },
    browse_revert_all: () => setDialog("discard"),
    global_undo_all: () =>
      settings.confirm_undo_all ? setDialog("discard-all") : discardAll(),
    jump_mode: () => setJumping(true),
    sidebar_toggle: toggleSidebar,
    pane_expand: toggleFull,
    layout_toggle: switchLayout,
  }

  return { works, run }
}

export type AppActions = ReturnType<typeof appActions>

interface OpenAction {
  label: string
  icon: LucideIcon
  /** What it works on, for the command palette. */
  detail?: string
  /** What it opens, or else what it does. */
  dialog?: DialogKind
  run?: () => void
  off?: boolean
  /** Parts it from those below. */
  line?: boolean
  action?: ActionName
}

/** Opens or closes all folders, for the menu of the sidebar and the command palette. */
export function treeActions({
  collection,
  expanded,
  expandAll,
}: AppState): OpenAction[] {
  const paths = folderPaths(collection?.tree ?? [])
  return [
    {
      label: "Expand all folders",
      icon: ChevronsUpDown,
      run: () => expandAll(true),
      off: paths.every((path) => expanded.has(path)),
    },
    {
      label: "Collapse all folders",
      icon: ChevronsDownUp,
      run: () => expandAll(false),
      off: !paths.some((path) => expanded.has(path)),
    },
  ]
}

/** The menu of the sidebar beside its rows, which works on the whole collection. */
export const rootActions = (app: AppState): OpenAction[] => [
  {
    label: "New request",
    icon: FilePlus,
    run: () => app.createInRoot("new-request"),
    action: "request_new",
  },
  {
    label: "New folder",
    icon: FolderPlus,
    run: () => app.createInRoot("new-folder"),
    action: "folder_new",
    line: true,
  },
  ...treeActions(app),
]

/** The actions on the open request, folder, or environment, for the menu and the command palette. */
export function openActions(app: AppState): OpenAction[] {
  const { environments, inEditor, current, folders, dirty, busy } = app
  const { yaml, docs, changes } = app
  const discard: OpenAction = {
    label: "Discard changes",
    icon: Undo2,
    dialog: "discard",
    off: !dirty,
    action: "browse_revert_all",
  }
  const editYaml: OpenAction = {
    label: yaml.label,
    icon: FileCode,
    run: yaml.toggle,
    off: !current && !app.folder,
    action: "request_edit_yaml",
  }
  const documentation: OpenAction = {
    label: docs.label,
    icon: BookText,
    run: docs.toggle,
    off: (!current && !app.folder) || yaml.isOpen,
  }
  const gitChanges: OpenAction[] = changes.isUseful
    ? [{ label: changes.label, icon: GitCompare, run: changes.toggle }]
    : []
  const { file } = app.repair
  if (!inEditor && file !== null)
    return [
      {
        label: "Open in editor",
        icon: ExternalLink,
        run: () => app.openInEditor({ dir: app.dir, path: file }),
      },
      discard,
      {
        label: "Delete",
        icon: Trash2,
        dialog: "delete",
        off: file === SETTINGS_FILE || !app.repair.current,
        action: "request_delete",
      },
    ]
  // Also while it still loads, when the menu opens with it.
  if (!inEditor && folders.path !== null)
    return [
      {
        label: "Run folder",
        icon: PersonRunning,
        detail: app.folder?.folder.name,
        run: () => app.openRunner(folders.path!),
      },
      {
        label: "New request here",
        icon: FilePlus,
        dialog: "new-request",
        action: "request_new",
      },
      {
        label: "New folder here",
        icon: FolderPlus,
        dialog: "new-folder",
        action: "folder_new",
      },
      editYaml,
      documentation,
      discard,
      {
        label: "Delete",
        icon: Trash2,
        dialog: "delete",
        off: !app.folder || app.folderBusy,
        action: "request_delete",
      },
    ]
  return [
    // The name of an environment is in its editor.
    ...(inEditor
      ? []
      : [
          {
            label: "Edit",
            icon: Pencil,
            dialog: "edit",
            action: "request_edit_overlay",
            off: !current || busy || !!yaml.problem,
          } as const,
          editYaml,
          documentation,
          ...gitChanges,
        ]),
    {
      label: "Duplicate",
      icon: Copy,
      dialog: "duplicate",
      off: inEditor ? !environments.current : !current || !!yaml.problem,
      action: inEditor ? "env_clone" : "request_clone",
    },
    ...(inEditor
      ? []
      : [
          {
            label: "Generate code",
            icon: CodeXml,
            dialog: "code",
            off: !current || !!yaml.problem,
          } as const,
        ]),
    discard,
    {
      label: "Delete",
      icon: Trash2,
      dialog: "delete",
      off: (!current && !environments.current) || busy,
      action: inEditor ? "env_delete" : "request_delete",
    },
  ]
}
