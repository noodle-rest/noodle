import {
  Columns2,
  Download,
  PanelLeft,
  PersonRunning,
  Rows2,
  Search,
  Settings,
  SlidersHorizontal,
  SquareChevronRight,
  X,
} from "lucide-react"
import { BusyIcon } from "../components/CancelIcon"
import { progressText } from "../runner/runner"
import type { AppState } from "./useAppState"

export function TitleBar({ app }: { app: AppState }) {
  const {
    settings,
    collection,
    environment,
    setPicker,
    sidebarHidden,
    toggleSidebar,
    keyFor,
    withKey,
    environmentColor,
    switchLayout,
    layoutLabel,
    inSettings,
    inCollection,
    openCollection,
    inRunner,
    runner,
    openRunner,
    preferences,
    collectionName: name,
  } = app
  // The layout that it changes to, like the buttons of a body.
  const LayoutIcon = settings.layout === "stacked" ? Columns2 : Rows2
  /** Only elsewhere: the runner shows it itself. */
  const progress =
    runner.running && !inRunner ? progressText(runner.run!) : undefined
  const collectionName = name || "No collection"
  return (
    <header className="titlebar" data-tauri-drag-region>
      <div data-tauri-drag-region>
        {app.dir && (
          <button
            className="outline keyed"
            aria-label="Sidebar"
            aria-pressed={!sidebarHidden}
            title={withKey(
              sidebarHidden ? "Show the sidebar" : "Hide the sidebar",
              "sidebar_toggle",
            )}
            onClick={toggleSidebar}
          >
            <PanelLeft size={14} />
            <kbd>{keyFor("sidebar_toggle")}</kbd>
          </button>
        )}
        <button
          className="outline keyed"
          aria-haspopup="dialog"
          aria-label={`Collection: ${collectionName}`}
          title={withKey("Switch collection", "collection_switcher")}
          onClick={() => setPicker("collections")}
        >
          <span className="name">{collectionName}</span>
          <kbd>{keyFor("collection_switcher")}</kbd>
        </button>
        {collection && (
          <button
            className="outline keyed"
            aria-label="Collection settings"
            aria-pressed={inCollection}
            title={withKey("Collection settings", "collection_settings_open")}
            onClick={openCollection}
          >
            <SlidersHorizontal size={14} />
            <kbd>{keyFor("collection_settings_open")}</kbd>
          </button>
        )}
        {collection && (
          <button
            className="outline keyed"
            aria-label="Runner"
            aria-pressed={inRunner}
            title={withKey("Runner", "runner_open")}
            onClick={() => openRunner()}
          >
            {progress ? <BusyIcon size={14} /> : <PersonRunning size={14} />}
            {progress && <span className="name">{progress}</span>}
            <kbd>{keyFor("runner_open")}</kbd>
          </button>
        )}
      </div>
      <div data-tauri-drag-region>
        {app.update.isNew ? (
          <button
            className="btn main"
            aria-haspopup="dialog"
            title={app.update.label}
            onClick={() => preferences.open("about")}
          >
            <Download size={14} />
            Update
          </button>
        ) : (
          app.news.isNew && (
            <div className="news">
              <button
                className="btn main"
                aria-label={app.news.label}
                onClick={app.news.open}
              >
                <span className="long">{app.news.label}</span>
                <span className="short">What's new</span>
              </button>
              <button
                className="btn main"
                aria-label="Dismiss"
                title="Dismiss"
                onClick={app.news.dismiss}
              >
                <X size={13} />
              </button>
            </div>
          )
        )}
        <button
          className="outline keyed"
          aria-haspopup="dialog"
          aria-label={`Environment: ${environment ?? "none"}`}
          title={withKey("Switch environment", "env_picker")}
          disabled={!collection}
          onClick={() => setPicker("environments")}
        >
          <span
            className="dot"
            style={{ background: environmentColor(environment) }}
          />
          <span className="name">{environment ?? "No environment"}</span>
          <kbd>{keyFor("env_picker")}</kbd>
        </button>
        {collection && (
          <button
            className="outline keyed"
            aria-label={layoutLabel}
            title={withKey(layoutLabel, "layout_toggle")}
            onClick={switchLayout}
          >
            <LayoutIcon size={14} />
            <kbd>{keyFor("layout_toggle")}</kbd>
          </button>
        )}
        {collection && (
          <button
            className="outline keyed"
            aria-haspopup="dialog"
            aria-label="Find a request"
            title={withKey("Find a request", "request_find")}
            onClick={() => setPicker("requests")}
          >
            <Search size={13} />
            <kbd>{keyFor("request_find")}</kbd>
          </button>
        )}
        {/* Without the footer, the mouse has no other way to them, or to Save. */}
        {!settings.gui_shortcuts && (
          <button
            className="outline keyed"
            aria-haspopup="dialog"
            aria-label="Commands"
            title={withKey("Commands", "command_palette")}
            // The selected row keeps the focus, for the command that restores it.
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setPicker("commands")}
          >
            <SquareChevronRight size={14} />
          </button>
        )}
        <button
          className="outline keyed"
          aria-haspopup="dialog"
          aria-label="Settings"
          aria-pressed={inSettings}
          title={withKey("Settings", "settings_open")}
          onClick={() => preferences.open()}
        >
          <Settings size={14} />
          <kbd>{keyFor("settings_open")}</kbd>
        </button>
      </div>
    </header>
  )
}
