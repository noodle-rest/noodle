import { folderTab } from "../folders/FolderPane"
import { footerHints, type Hint } from "../keyboard/footer"
import type { AppActions } from "./actions"
import type { AppState } from "./useAppState"

export function StatusBar({
  app,
  actions: { works, run },
}: {
  app: AppState
  actions: AppActions
}) {
  const {
    collection,
    inEditor,
    inSettings,
    inCollection,
    preferences,
    current,
    folder,
    folders,
    full,
    dialog,
    picker,
    menuAt,
    activePane,
    focused,
    jumping,
    requestTab,
    responseActions: { view, saved, copied, tab },
    inBody,
    keyFor,
    response,
    bodyText,
    dirty,
  } = app
  const footer = footerHints({
    environments: inEditor,
    settings: inCollection ? preferences.tab : undefined,
    runner: app.inRunner
      ? {
          showsRun: app.runner.showsRun,
          running: app.runner.running,
          open: !!app.runner.open,
        }
      : undefined,
    dirty,
    pane: activePane,
    focus: focused,
    request: !!current,
    folder: !!folder,
    full: !!full,
    collection: !!collection,
    requestTab: folder ? folderTab(folders) : requestTab,
    view: app.yaml.isOpen || app.docs.isOpen,
    bodyType: current?.draft.bodyType,
    responseText: !!bodyText,
    file:
      inBody && response?.file
        ? { ...response.file, saved: !!saved, isText: !!response.body }
        : undefined,
    otherView: inBody ? view.other : undefined,
    otherFormat:
      inBody && app.responseActions.run.switchFormat ? view.format : undefined,
    list: view.list || view.visual,
    otherTab: !!tab,
    overlay: !!(picker || dialog || menuAt || inSettings),
    jumping,
  })
  const footerHint = ({ action, key, word, main }: Hint) => {
    const isCopied = !!action && action === copied
    const label = (
      <span className="label">
        <kbd>{action ? keyFor(action) : key}</kbd> {isCopied ? "copied" : word}
      </span>
    )
    if (!action) return <span key={word}>{label}</span>
    return (
      <button
        key={word}
        className={isCopied ? "s2" : main ? "main" : undefined}
        onClick={() => {
          if (works[action]?.(false) ?? true) void run[action](document.body)
        }}
      >
        {label}
      </button>
    )
  }
  return (
    <footer
      className="statusbar"
      aria-label="Shortcuts"
      // The selected row keeps the focus, because the shortcuts work on it.
      onMouseDown={(event) => event.preventDefault()}
    >
      <div>{footer.left.map(footerHint)}</div>
      <div>{footer.right.map(footerHint)}</div>
    </footer>
  )
}
