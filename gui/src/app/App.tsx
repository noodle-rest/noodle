import { useLayoutEffect, useMemo } from "react"
import { call, type Settings } from "../backend/noodle"
import { WithKey } from "../components/FormatButton"
import {
  DefineVariables,
  VariableValues,
  type ReadVariable,
} from "../editor/variableValues"
import { WrapLines } from "../editor/CodeEditor"
import { NoticeContext, ValueActionsContext } from "../response/valueActions"
import { focusKind, noteFocus, type Pane } from "../keyboard/navigation"
import { isMac } from "../platform"
import { applyFontSize } from "../theme"
import { appActions } from "./actions"
import { Content } from "./Content"
import { AppNotice } from "./Notice"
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
    environments,
    current,
    folder,
    sidebar,
    setSidebar,
    toggleSidebar,
    sidebarHidden,
    setPane,
    activePane,
    setFocused,
    jumping,
    setJumping,
  } = app
  const { dir, environment } = app
  const { gui_shortcuts, gui_font_size, gui_wrap_lines } = app.settings
  // On the root, because a dialog that fades out is outside the app.
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("no-shortcuts", !gui_shortcuts)
  }, [gui_shortcuts])
  useLayoutEffect(() => applyFontSize(gui_font_size), [gui_font_size])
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
    // The window of the settings has panes of its own.
    if (!area || area.closest(".settings-window")) return
    setPane(area.dataset.pane as Pane)
  }

  return (
    <VariableValues value={readVariable}>
      <DefineVariables value={app.defineMissing}>
        <WrapLines value={gui_wrap_lines}>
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

            <ValueActionsContext value={app.valueActions}>
              <main
                aria-label={
                  current?.request.name ??
                  folder?.folder.name ??
                  environments.current?.file.name ??
                  (app.inEditor ? undefined : app.repair.file) ??
                  (app.inRunner ? "Runner" : undefined) ??
                  (app.inCollection ? app.collectionName : undefined)
                }
              >
                <WithKey value={app.withKey}>
                  <NoticeContext value={<AppNotice app={app} />}>
                    <Content app={app} />
                  </NoticeContext>
                </WithKey>
                {!app.inSettings && <AppNotice app={app} />}
              </main>
            </ValueActionsContext>

            {gui_shortcuts && <StatusBar app={app} actions={actions} />}
            <Overlays app={app} />
          </div>
        </WrapLines>
      </DefineVariables>
    </VariableValues>
  )
}
