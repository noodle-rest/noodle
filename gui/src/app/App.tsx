import { X } from "lucide-react"
import type { Settings } from "../backend/noodle"
import { focusKind, noteFocus, type Pane } from "../keyboard/navigation"
import { isMac } from "../platform"
import { appActions } from "./actions"
import { Content } from "./Content"
import { Overlays } from "./Overlays"
import { Sidebar } from "./Sidebar"
import { Divider } from "./Split"
import { StatusBar } from "./StatusBar"
import { TitleBar } from "./TitleBar"
import { defaultSidebar, useAppState } from "./useAppState"
import { useShortcuts } from "./useShortcuts"

export function App({ initial }: { initial: Settings }) {
  const app = useAppState(initial)
  const {
    settings,
    environments,
    current,
    notice,
    setNotice,
    sidebar,
    setSidebar,
    sidebarHidden,
    setPane,
    activePane,
    setFocused,
    jumping,
    setJumping,
    setDismissed,
    shownNotice,
  } = app
  const actions = appActions(app)
  useShortcuts(app, actions)

  // Clicks count too: Safari's engine does not focus a clicked button.
  const activate = ({
    target,
    type,
  }: {
    target: EventTarget
    type: string
  }) => {
    if (type === "focus") {
      noteFocus(target as Element)
      setFocused(focusKind(target as Element))
    } else setJumping(false)
    const area = (target as Element).closest<HTMLElement>("[data-pane]")
    if (!area) return
    setPane(area.dataset.pane as Pane)
  }

  return (
    <div
      className={`app ${isMac ? "mac" : ""} ${sidebarHidden ? "no-sidebar" : ""} ${jumping ? "jumping" : ""}`}
      style={{ "--sidebar": `${sidebar}px` } as React.CSSProperties}
      data-active={activePane}
      onPointerDown={activate}
      onFocus={activate}
    >
      <TitleBar app={app} />
      <Sidebar app={app} />
      <Divider
        label="Resize the sidebar"
        vertical
        value={sidebar}
        min={200}
        max={480}
        step={20}
        onChange={setSidebar}
        onReset={() => setSidebar(defaultSidebar())}
        valueAt={({ clientX }) => clientX - 4}
      />

      <main
        aria-label={current?.request.name ?? environments.current?.file.name}
      >
        <Content app={app} />
        {shownNotice && (
          <div
            className={shownNotice.error ? "notice error" : "notice"}
            role={shownNotice.error ? "alert" : "status"}
          >
            {shownNotice.text}
            <button
              className="icon-button"
              aria-label="Dismiss"
              onClick={() =>
                notice
                  ? setNotice(undefined)
                  : setDismissed(settings.keybindError)
              }
            >
              <X size={14} />
            </button>
          </div>
        )}
      </main>

      <StatusBar app={app} actions={actions} />
      <Overlays app={app} />
    </div>
  )
}
