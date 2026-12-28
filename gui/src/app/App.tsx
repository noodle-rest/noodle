import { useMemo } from "react"
import { call, type Settings } from "../backend/noodle"
import { VariableValues, type ReadVariable } from "../editor/variableValues"
import { focusKind, noteFocus, type Pane } from "../keyboard/navigation"
import { isMac } from "../platform"
import { appActions } from "./actions"
import { Content } from "./Content"
import { Notice } from "./Notice"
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
    folder,
    notice,
    setNotice,
    sidebar,
    setSidebar,
    toggleSidebar,
    sidebarHidden,
    setPane,
    activePane,
    setFocused,
    jumping,
    setJumping,
    setDismissed,
    shownNotice,
  } = app
  const { dir, environment } = app
  const readVariable = useMemo<ReadVariable | undefined>(
    () =>
      environment
        ? (names) => call("variableValues", { dir, environment, names })
        : undefined,
    [dir, environment],
  )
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
    <VariableValues value={readVariable}>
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
          hidden={sidebarHidden ? "start" : null}
          onHide={toggleSidebar}
          onChange={setSidebar}
          onReset={() => setSidebar(defaultSidebar())}
          valueAt={({ clientX }) => clientX - 4}
        />

        <main
          aria-label={
            current?.request.name ??
            folder?.folder.name ??
            environments.current?.file.name ??
            (app.inSettings ? "Settings" : undefined)
          }
        >
          <Content app={app} />
          {shownNotice && (
            <Notice
              {...shownNotice}
              onDismiss={() =>
                notice
                  ? setNotice(undefined)
                  : setDismissed(settings.keybindError)
              }
            />
          )}
        </main>

        <StatusBar app={app} actions={actions} />
        <Overlays app={app} />
      </div>
    </VariableValues>
  )
}
