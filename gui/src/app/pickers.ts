import { FolderPlus } from "lucide-react"
import type { PaletteAction, PaletteItem } from "../components/Palette"
import { recentFirst } from "../requests/recent"
import { allRequests, parentPath } from "../requests/tree"
import { optionsOf } from "../components/controls"
import { applyTheme, THEME_MODES, themeChoices } from "../theme"
import { SWITCH_LABELS } from "../response/bodyView"
import { ACTIONS } from "../keyboard/keys"
import { rowBehind } from "../keyboard/navigation"
import { appActions, openActions, treeActions } from "./actions"
import { formatMarkdown, searchEditor } from "../editor/CodeEditor"
import { FORMAT_BUTTONS } from "../requests/DocumentationTab"
import type { AppState, Picker } from "./useAppState"

const MODES = optionsOf(THEME_MODES)

/** The content of each list that the palette can show. */
export function appPickers(app: AppState) {
  const {
    settings,
    configure,
    dir,
    collection,
    switchEnvironment,
    environment,
    inEditor,
    selectedId,
    select,
    current,
    folder,
    send,
    cancel,
    setDialog,
    setPicker,
    sidebarHidden,
    toggleSidebar,
    activePane,
    full,
    canExpand,
    toggleFull,
    labelOf,
    switchLayout,
    layoutLabel,
    fromHome,
    preferences,
    openCollection,
    openJar,
    openInEditor,
    openEditor,
    closeEditor,
    leave,
    switchCollection,
    ask,
    saveOpen,
    environmentColor,
    dirty,
    busy,
    response,
    responseActions,
    responseTab,
    searchPane,
  } = app
  const { theme, theme_mode, collections } = settings
  const switchSetting = (
    name: "gui_shortcuts" | "gui_last_status" | "gui_git_changes",
    what: string,
  ) => ({
    label: `${settings[name] ? "Hide" : "Show"} ${what}`,
    run: () => configure({ [name]: !settings[name] }),
  })
  /** In the menus, so that the mouse can also leave the editor. */
  const editorItem = inEditor
    ? { label: "Close environments", run: closeEditor }
    : {
        label: "Edit environments",
        name: "env_editor" as const,
        shortcut: labelOf("env_editor"),
        run: openEditor,
      }
  const { view, saved, run, tab } = responseActions
  const file = response?.file
  /** Only the Visual view knows its selected row. */
  const pathButton = document.querySelector<HTMLElement>(
    '[data-pane="response"] .path',
  )
  /** The body or script on the screen. */
  const requestEditor =
    full === "response"
      ? null
      : document.querySelector<HTMLElement>('[data-pane="request"] .editor')
  const inFile = !inEditor && !!app.repair.current
  const kind = inEditor
    ? "environment"
    : inFile
      ? "file"
      : folder
        ? "folder"
        : "request"
  const row = activePane === "request" ? rowBehind() : null
  const canRevert =
    !!row?.dataset.field ||
    !!row?.querySelector(".remove:enabled") ||
    (!!row && !!current && app.requestTab === "Path")
  /** The first command of what is open. */
  const mainItem: PaletteItem | undefined = busy
    ? {
        label: "Cancel request",
        shortcut: labelOf("request_send"),
        run: cancel,
      }
    : inEditor
      ? {
          label: "New environment",
          shortcut: labelOf("env_new"),
          run: () => ask("new-environment"),
        }
      : current && {
          label: "Send request",
          shortcut: labelOf("request_send"),
          run: () => void send(),
        }
  const openItems: PaletteItem[] = [
    ...(mainItem ? [mainItem] : []),
    ...(dirty
      ? [
          {
            label: `Save ${kind}`,
            shortcut: labelOf(inEditor ? "env_save" : "request_save"),
            run: () => void saveOpen(),
          },
        ]
      : []),
    ...openActions(app)
      // The commands to create something have their own group.
      .filter(({ off, dialog = "" }) => !off && !/^new-/.test(dialog))
      .map(({ label, detail, dialog, run, action }) => ({
        // The menus say it with their place.
        label: /^(Edit|Duplicate|Delete)$/.test(label)
          ? `${label} ${kind}`
          : label,
        detail,
        shortcut: action && labelOf(action),
        run: run ?? (() => ask(dialog!)),
      })),
    ...(canRevert
      ? [
          {
            label: ACTIONS.browse_delete[1],
            shortcut: labelOf("browse_delete"),
            run: () => {
              row!.focus()
              appActions(app).run.browse_delete(row!)
            },
          },
        ]
      : []),
    ...(requestEditor
      ? [
          {
            label: `Search ${kind} text`,
            run: () => searchEditor(requestEditor),
          },
        ]
      : []),
  ]
  /** Of what is open, which can also be the collection. */
  const documentation = document.querySelector<HTMLElement>(
    '[data-pane="request"]:not([inert]) .editor.markdown',
  )
  const formatItems: PaletteItem[] = documentation
    ? [
        ...FORMAT_BUTTONS.map(([format, label]) => ({
          label: `Format: ${label}`,
          run: () => formatMarkdown(documentation.parentElement!, format),
        })),
        ...(documentation.querySelector(".md-task")
          ? [
              {
                label: "Check or uncheck the task",
                run: () =>
                  formatMarkdown(documentation.parentElement!, "check"),
              },
            ]
          : []),
      ]
    : []
  const { token } = app
  const tokenItems: PaletteItem[] = !token
    ? []
    : token.fetching
      ? [{ label: "Stop getting the OAuth 2 token", run: token.cancel }]
      : [
          { label: "Get an OAuth 2 token", run: () => void token.get() },
          { label: "Copy the OAuth 2 token", run: token.copy },
          { label: "Clear the OAuth 2 token", run: token.clear },
        ]
  const commandOf = (
    name: Parameters<typeof labelOf>[0],
    label: string,
  ): PaletteItem => ({
    label,
    shortcut: labelOf(name),
    run: () => void appActions(app).run[name](document.body),
  })
  const scriptItems: PaletteItem[] = [
    ...(app.script.file
      ? [commandOf("script_open_external", "Open the script in an editor")]
      : []),
    ...(app.script.before.length
      ? [commandOf("script_execution_order", "Go to the order of the scripts")]
      : []),
  ]
  const activityItems: PaletteItem[] = app.hasActivity
    ? [commandOf("activity_export", "Export activity as CSV")]
    : []
  const responseItems: PaletteItem[] = [
    ...(app.atValue && activePane === "response"
      ? [
          commandOf("response_value_copy", "Copy the selected long value"),
          commandOf("response_value_save", "Save the selected long value"),
        ]
      : []),
    ...(tab
      ? [
          {
            label: `Copy response ${tab.what}`,
            shortcut: labelOf("response_copy_body"),
            run: run.copyTab,
          },
        ]
      : []),
    ...(file?.complete
      ? [
          {
            label: "Save response file",
            shortcut: labelOf("response_save_file"),
            run: run.save,
          },
        ]
      : []),
    ...(saved
      ? [
          {
            label: "Open saved response",
            shortcut: labelOf("response_open_file"),
            run: run.open,
          },
        ]
      : []),
    ...(file && !file.copyError
      ? [
          {
            label: response!.body
              ? "Copy response body"
              : "Copy response as base64",
            // The key copies the open tab.
            shortcut:
              responseTab === "Body"
                ? labelOf("response_copy_body")
                : undefined,
            run: run.copy,
          },
        ]
      : []),
    ...(file?.details
      ? [
          {
            label: "Copy response details",
            shortcut: labelOf("response_copy_metadata"),
            run: run.copyDetails,
          },
        ]
      : []),
    ...(view.other
      ? [
          {
            label: SWITCH_LABELS[view.other],
            shortcut: labelOf("response_body_view"),
            run: run.switchView,
          },
        ]
      : []),
    ...(view.format && run.switchFormat
      ? [
          {
            label: SWITCH_LABELS[view.format],
            // The key formats the request while its pane is the active one.
            shortcut: app.inBody ? labelOf("editor_format") : undefined,
            run: run.switchFormat,
          },
        ]
      : []),
    ...(pathButton
      ? [
          {
            label: "Copy the path of the selected value",
            run: () => pathButton.click(),
          },
        ]
      : []),
    // The button of a JSON source opens JSONPath instead.
    ...(responseActions.query && responseTab === "Body" && full !== "request"
      ? [
          {
            label: "Search response text",
            run: () => searchPane(true),
          },
        ]
      : []),
  ]
  const pickers: Record<
    Picker,
    () => {
      placeholder: string
      hint?: string
      actions?: PaletteAction[]
      create?: (query: string) => PaletteItem
      items: PaletteItem[]
      onHighlight?: (item: PaletteItem) => void
    }
  > = {
    commands: () => ({
      placeholder: "Search commands",
      hint: `Noodle v${settings.version}`,
      items: [
        ...(current || folder || inEditor || inFile
          ? [...openItems, ...tokenItems, ...scriptItems, ...activityItems]
          : []
        ).map((item, index) => ({
          ...(!index && { group: kind[0]!.toUpperCase() + kind.slice(1) }),
          ...item,
        })),
        ...formatItems.map((item, index) => ({
          ...(!index && { group: "Documentation" }),
          ...item,
        })),
        ...responseItems.map((item, index) => ({
          ...(!index && { group: "Response" }),
          ...item,
        })),
        ...(collection && !inEditor
          ? [
              {
                group: "Create",
                label: "New request",
                shortcut: labelOf("request_new"),
                run: () => setDialog("new-request"),
              },
              {
                label: "New folder",
                shortcut: labelOf("folder_new"),
                run: () => setDialog("new-folder"),
              },
            ]
          : []),
        {
          ...((!collection || inEditor) && { group: "Create" }),
          label: "New collection",
          run: () => app.newCollection(),
        },
        {
          label: "Open a folder",
          run: app.chooseFolder,
        },
        {
          label: "Import collection",
          run: () => setDialog("import"),
        },
        ...(collection
          ? [
              {
                label: "Export collection",
                run: () => setDialog("export"),
              },
            ]
          : []),
        ...(collection
          ? [
              {
                group: "Go to",
                label: "Find request",
                shortcut: labelOf("request_find"),
                run: () => setPicker("requests"),
              },
              {
                label: "Switch environment",
                shortcut: labelOf("env_picker"),
                run: () => setPicker("environments"),
              },
              editorItem,
              {
                label: "Collection settings",
                shortcut: labelOf("collection_settings_open"),
                run: openCollection,
              },
              {
                label: "Run collection",
                shortcut: labelOf("runner_open"),
                run: () => app.openRunner(),
              },
              {
                label: "Cookies",
                shortcut: labelOf("cookie_jar_open"),
                run: openJar,
              },
              {
                label: "Open collection in editor",
                run: () => openInEditor({ dir }),
              },
            ]
          : []),
        ...(dir
          ? [
              {
                // Also for one that could not be read.
                ...(!collection && { group: "Go to" }),
                label: "Reload collection",
                run: () => void app.reloadCollection(),
              },
            ]
          : []),
        {
          ...(!dir && { group: "Go to" }),
          label: "Switch collection",
          shortcut: labelOf("collection_switcher"),
          run: () => setPicker("collections"),
        },
        {
          label: "Settings",
          shortcut: labelOf("settings_open"),
          run: () => preferences.open(),
        },
        {
          label: "Open settings in editor",
          run: () => openInEditor({}),
        },
        {
          label: "Install the Noodle skill for agents",
          run: () => void app.installSkill(),
        },
        {
          label: "Install noodle in the terminal",
          run: () => void app.installCli(),
        },
        ...(app.update.run
          ? [{ label: app.update.label, run: app.update.run }]
          : []),
        ...(app.news.isNew
          ? [{ label: app.news.label, run: app.news.open }]
          : []),
        {
          label: "Change theme",
          shortcut: labelOf("theme_picker"),
          run: () => setPicker("themes"),
        },
        {
          label: "Change theme mode",
          run: () => setPicker("modes"),
        },
        {
          label: layoutLabel,
          shortcut: labelOf("layout_toggle"),
          run: switchLayout,
        },
        ...(dir
          ? [
              {
                label: sidebarHidden ? "Show the sidebar" : "Hide the sidebar",
                shortcut: labelOf("sidebar_toggle"),
                run: toggleSidebar,
              },
              switchSetting("gui_last_status", "last status in the list"),
              switchSetting("gui_git_changes", "Git changes in the list"),
            ]
          : []),
        switchSetting("gui_shortcuts", "shortcuts"),
        {
          label: settings.gui_wrap_lines
            ? "Do not wrap long lines"
            : "Wrap long lines",
          run: () => configure({ gui_wrap_lines: !settings.gui_wrap_lines }),
        },
        ...(inEditor ? [] : treeActions(app))
          .filter(({ off }) => !off)
          .map(({ label, run }) => ({ label, run: run! })),
        ...(full || canExpand
          ? [
              {
                label: full ? "Show both panes" : `Expand the ${activePane}`,
                shortcut: labelOf("pane_expand"),
                run: toggleFull,
              },
            ]
          : []),
        ...(app.showLastNotice
          ? [{ label: "Show the last notice", run: app.showLastNotice }]
          : []),
        {
          label: "Keyboard shortcuts",
          shortcut: labelOf("help_toggle"),
          run: () => setDialog("shortcuts"),
        },
      ],
    }),
    requests: () => ({
      placeholder: "Find request",
      items: recentFirst(
        allRequests(collection?.tree ?? []),
        app.recent,
        selectedId,
      ).map(({ request, ...place }) => ({
        ...place,
        label: request.name,
        // The start is the same in most of them.
        address: request.url.replace(/^(\$\w+|\w+:\/\/[^/?#]+)(?=[/?#])/, ""),
        detail: parentPath(request.id),
        keywords: `${request.id} ${request.url}`,
        method: request.method,
        active: request.id === selectedId,
        run: () => leave(() => select(request.id)),
      })),
    }),
    collections: () => ({
      placeholder: "Switch collection",
      stacked: true,
      actions: [
        { label: "New", run: () => app.newCollection() },
        { label: "Open a folder", run: app.chooseFolder },
        { label: "Import", run: () => setDialog("import") },
      ],
      create: (query) => ({
        label: `Create “${query}”`,
        detail: "Asks where before it creates anything",
        icon: FolderPlus,
        run: () => app.newCollection(query),
      }),
      items: collections.map(({ path, name }) => ({
        label: name,
        detail: fromHome(path),
        active: path === dir,
        run: () => switchCollection({ path, name }),
      })),
    }),
    failures: () => ({
      placeholder: "Open a failure",
      stacked: true,
      items: app.failures.map(({ text, detail, open }) => ({
        label: text,
        detail,
        run: open,
      })),
    }),
    environments: () => ({
      placeholder: "Switch environment",
      actions: [{ ...editorItem, title: "Shared with the terminal app" }],
      items: [
        ...(collection?.environments ?? []).map(({ name }) => ({
          label: name,
          dot: environmentColor(name),
          active: name === environment,
          run: () => switchEnvironment(name),
        })),
        {
          label: "No environment",
          dot: environmentColor(),
          active: !environment,
          run: () => switchEnvironment(undefined),
        },
      ],
    }),
    themes: () => ({
      placeholder: "Change theme",
      hint: "Also changes the terminal app",
      items: themeChoices(theme_mode).map(({ name, detail, swatches }) => ({
        label: name,
        detail,
        swatches,
        active: name === theme,
        run: () => configure({ theme: name }),
      })),
      onHighlight: ({ label }) => applyTheme(label, theme_mode),
    }),
    modes: () => ({
      placeholder: "Change theme mode",
      hint: "Only in this app",
      items: MODES.map(({ id, label }) => ({
        label,
        active: id === theme_mode,
        run: () => configure({ theme_mode: id }),
      })),
      onHighlight: ({ label }) =>
        applyTheme(theme, MODES.find((mode) => mode.label === label)?.id),
    }),
  }
  return pickers
}
