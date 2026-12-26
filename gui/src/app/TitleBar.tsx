import { ChevronDown, PanelLeft, Search } from "lucide-react"
import type { AppState } from "./useAppState"

export function TitleBar({ app }: { app: AppState }) {
  const {
    settings,
    dir,
    collection,
    environment,
    inEditor,
    setPicker,
    sidebarHidden,
    toggleSidebar,
    keyFor,
    withKey,
    saveOpen,
    environmentColor,
    dirty,
  } = app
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
          aria-haspopup="dialog"
          title={withKey("Switch collection", "collection_switcher")}
          onClick={() => setPicker("collections")}
        >
          <span className="name">{collectionName}</span>
          <ChevronDown size={14} />
        </button>
      </div>
      <div data-tauri-drag-region>
        {/* The one of an environment is always in the footer. */}
        {dirty && !inEditor && (
          <button className="save" onClick={() => void saveOpen()}>
            <span className="label">
              Save <kbd>{keyFor("request_save")}</kbd>
            </span>
          </button>
        )}
        <button
          className="outline"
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
        </button>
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
      </div>
    </header>
  )
}
