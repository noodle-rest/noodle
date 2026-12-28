import { Columns2, PanelLeft, Rows2, Search, Settings } from "lucide-react"
import type { AppState } from "./useAppState"

export function TitleBar({ app }: { app: AppState }) {
  const {
    settings,
    dir,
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
    openSettings,
    closeSettings,
  } = app
  // The layout that it changes to, like the buttons of a body.
  const LayoutIcon = settings.layout === "stacked" ? Columns2 : Rows2
  const collectionName =
    settings.collections.find(({ path }) => path === dir)?.name ??
    (dir || "No collection")
  return (
    <header className="titlebar" data-tauri-drag-region>
      <div data-tauri-drag-region>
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
      </div>
      <div data-tauri-drag-region>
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
            title="Find a request"
            onClick={() => setPicker("requests")}
          >
            <Search size={13} />
            <kbd>{keyFor("request_find")}</kbd>
          </button>
        )}
        <button
          className="outline keyed"
          aria-label="Settings"
          aria-pressed={inSettings}
          title={withKey(
            inSettings ? "Close the settings" : "Settings",
            "settings_open",
          )}
          onClick={inSettings ? closeSettings : openSettings}
        >
          <Settings size={14} />
          <kbd>{keyFor("settings_open")}</kbd>
        </button>
      </div>
    </header>
  )
}
