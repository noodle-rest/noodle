import {
  Folders,
  Globe,
  Info,
  Keyboard,
  Palette,
  SlidersHorizontal,
  X,
} from "lucide-react"
import { useEffect, useRef } from "react"
import { AppNotice } from "../app/Notice"
import type { AppState } from "../app/useAppState"
import { call } from "../backend/noodle"
import {
  Choice,
  optionsOf,
  Select,
  Setting,
  Stepper,
  Swatches,
  Switch,
} from "../components/controls"
import { useExit } from "../components/useExit"
import { FONT_SIZE } from "../../../src/fontSize"
import { keyLabel } from "../keyboard/keys"
import { enterPane } from "../keyboard/navigation"
import { applyTheme, THEME_MODES, themeChoices } from "../theme"
import { AboutPage } from "./AboutPage"
import { CollectionsPage } from "./CollectionsPage"
import { KeyboardPage } from "./KeyboardPage"
import { APP_PAGES, type AppPage } from "./pages"
import { ProxyPage } from "./ProxyPage"

const MODES = optionsOf(THEME_MODES)
const LAYOUTS = optionsOf({
  stacked: "Stacked",
  "side-by-side": "Side by side",
})
const ICONS = {
  appearance: Palette,
  behavior: SlidersHorizontal,
  proxy: Globe,
  collections: Folders,
  keyboard: Keyboard,
  about: Info,
}

/** The settings of the app, over whatever is open. Its panes have the keys of those of the app. */
export function SettingsWindow({ app }: { app: AppState }) {
  const { preferences } = app
  const page = preferences.page!
  const dialog = useRef<HTMLDialogElement>(null)
  useExit(dialog)
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    dialog.current!.showModal()
    enterPane("sidebar")
    return () => before?.focus()
  }, [])
  return (
    <dialog
      ref={dialog}
      className="settings-window"
      aria-label="Settings"
      onCancel={(event) => {
        event.preventDefault()
        preferences.close()
      }}
      onClose={({ target, currentTarget }) => {
        // Not a dialog inside this one.
        if (target === currentTarget) preferences.close()
      }}
    >
      <header>
        <h2>Settings</h2>
        <button
          className="icon-button"
          aria-label="Close"
          title={app.withKey("Close", "settings_open")}
          onClick={preferences.close}
        >
          <X size={16} />
        </button>
      </header>
      <nav
        data-pane="sidebar"
        aria-label="Settings"
        tabIndex={-1}
        onClick={({ target }) =>
          // Safari's engine does not do this, and the arrows start here.
          (target as Element).closest<HTMLElement>(".row")?.focus()
        }
      >
        <ul>
          {(Object.keys(APP_PAGES) as AppPage[]).map((id) => {
            const Icon = ICONS[id]
            return (
              <li key={id}>
                <button
                  className="row"
                  aria-current={id === page}
                  onClick={() => preferences.open(id)}
                >
                  <Icon size={15} />
                  <span className="name">{APP_PAGES[id]}</span>
                </button>
              </li>
            )
          })}
        </ul>
      </nav>
      <section
        key={page}
        className="scroll"
        data-pane="request"
        aria-label={APP_PAGES[page]}
        tabIndex={-1}
      >
        {preferences.app ? (
          <Page app={app} />
        ) : (
          <p className="empty">Loading…</p>
        )}
      </section>
      <AppNotice app={app} />
    </dialog>
  )
}

function Page({ app }: { app: AppState }) {
  const { preferences, settings, dir, keys, fromHome } = app
  switch (preferences.page!) {
    case "appearance":
      return <Appearance app={app} />
    case "behavior":
      return <Behavior app={app} />
    case "proxy":
      return <ProxyPage settings={preferences} />
    case "collections":
      return (
        <CollectionsPage
          settings={preferences}
          collections={settings.collections}
          {...{ dir, fromHome }}
        />
      )
    case "keyboard":
      return (
        <KeyboardPage
          settings={preferences}
          keys={keys}
          changed={settings.keybinds}
        />
      )
    case "about":
      return (
        <AboutPage
          version={settings.version}
          update={app.update}
          fail={preferences.fail}
        />
      )
  }
}

function Appearance({ app }: { app: AppState }) {
  const { settings, configure } = app
  return (
    <div className="card">
      <Setting label="Theme" help="Also changes the terminal app">
        {(props) => (
          <Select
            {...props}
            options={themeChoices(settings.theme_mode).map(
              ({ name, swatches }) => ({
                id: name,
                label: name,
                badge: <Swatches colors={swatches} />,
              }),
            )}
            value={settings.theme}
            onChange={(theme) => configure({ theme })}
            onPreview={(theme) =>
              applyTheme(theme ?? settings.theme, settings.theme_mode)
            }
          />
        )}
      </Setting>
      <Setting
        label="Mode"
        help="System follows the appearance of the computer"
      >
        {(props) => (
          <Choice
            {...props}
            options={MODES}
            value={settings.theme_mode}
            onChange={(theme_mode) => configure({ theme_mode })}
          />
        )}
      </Setting>
      <Setting label="Layout" help="Where the response goes">
        {(props) => (
          <Choice
            {...props}
            options={LAYOUTS}
            value={settings.layout}
            onChange={(layout) => configure({ layout })}
          />
        )}
      </Setting>
      <Setting
        label="Font size"
        help={`Of the app and the code, also with ${keyLabel("ctrl++")} and ${keyLabel("ctrl+-")}`}
      >
        {(props) => (
          <Stepper
            {...props}
            {...FONT_SIZE}
            unit="px"
            value={settings.gui_font_size}
            onChange={app.setFontSize}
          />
        )}
      </Setting>
      <Setting
        label="Wrap long lines"
        help="In bodies, scripts, YAML, and generated code, unless a line is extremely long"
      >
        {(props) => (
          <Switch
            {...props}
            checked={settings.gui_wrap_lines}
            onChange={(on) => configure({ gui_wrap_lines: on })}
          />
        )}
      </Setting>
      <Setting
        label="Show shortcuts"
        help="On buttons, in lists, and in the bar at the bottom; when off, in tooltips and the command palette"
      >
        {(props) => (
          <Switch
            {...props}
            checked={settings.gui_shortcuts}
            onChange={(on) => configure({ gui_shortcuts: on })}
          />
        )}
      </Setting>
      <Setting
        label="Show last status"
        help="In the list of requests: 200, 404, or ERR"
      >
        {(props) => (
          <Switch
            {...props}
            checked={settings.gui_last_status}
            onChange={(on) => configure({ gui_last_status: on })}
          />
        )}
      </Setting>
      <Setting
        label="Show Git changes"
        help="In the list of requests, when the collection is in a Git repository"
      >
        {(props) => (
          <Switch
            {...props}
            checked={settings.gui_git_changes}
            onChange={(on) => configure({ gui_git_changes: on })}
          />
        )}
      </Setting>
    </div>
  )
}

function Behavior({ app }: { app: AppState }) {
  const { settings, configure, preferences } = app
  const { editors, editor } = preferences.app!
  return (
    <div className="card">
      <Setting
        label="Confirm undo all"
        help="Ask before discarding every unsaved request and folder change"
      >
        {(props) => (
          <Switch
            {...props}
            checked={settings.confirm_undo_all}
            onChange={(on) => configure({ confirm_undo_all: on })}
          />
        )}
      </Setting>
      <Setting
        label="Format on save"
        help="Format scripts, tests, and JSON bodies when they are saved"
      >
        {(props) => (
          <Switch
            {...props}
            checked={settings.format_on_save}
            onChange={(on) => configure({ format_on_save: on })}
          />
        )}
      </Setting>
      <Setting
        label="External editor"
        help="Opens the folders of collections and settings from the command palette"
      >
        {(props) => (
          <Select
            {...props}
            aria-label="External editor"
            options={
              editors.length
                ? editors
                : [{ id: "none" as never, label: "None found" }]
            }
            value={editor}
            disabled={!editors.length}
            onChange={(external_editor) =>
              preferences
                .write(() => call("configure", { external_editor }))
                .catch(preferences.fail)
            }
          />
        )}
      </Setting>
    </div>
  )
}
