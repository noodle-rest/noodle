import { folderTab } from "../folders/FolderPane"
import { footerHints, keyPress, type Hint } from "../keyboard/footer"
import { SETTINGS_FILE } from "../repair/files"
import type { AppActions } from "./actions"
import type { AppState } from "./useAppState"

/** Does what the key does where the focus is. */
function press(label: string) {
  const target = document.activeElement as HTMLElement
  const event = new KeyboardEvent("keydown", {
    ...keyPress(label),
    bubbles: true,
    cancelable: true,
  })
  // The browser itself presses a button only for a real key.
  if (
    target.dispatchEvent(event) &&
    /^(Enter| )$/.test(event.key) &&
    target.matches("button")
  )
    target.click()
}

export function StatusBar({
  app,
  actions: { works, run },
}: {
  app: AppState
  actions: AppActions
}) {
  const {
    dir,
    collection,
    repair,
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
          tab: app.runner.tab,
          hasRun: !!app.runner.run,
          open: app.inResult,
          failed: !!app.failures.length,
        }
      : undefined,
    dirty,
    pane: activePane,
    focus: focused,
    request: !!current,
    folder: !!folder,
    repair: repair.current && { canDelete: repair.file !== SETTINGS_FILE },
    start: !dir,
    full: !!full,
    collection: !!collection,
    requestTab: folder ? folderTab(folders) : requestTab,
    view: app.yaml.isOpen || app.docs.isOpen || app.changes.isOpen,
    changes: app.changes.isOpen,
    canCheck: inBody && !!app.responseActions.check,
    picked: app.responseTab === "Timeline" ? app.picked.length : undefined,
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
    atValue: app.atValue,
    missing: app.missing,
    script: { file: !!app.script.file, order: !!app.script.before.length },
    activity: app.hasActivity,
    otherTab: !!tab,
    overlay: !!(
      picker ||
      dialog ||
      menuAt ||
      inSettings ||
      app.defining ||
      app.checkMenu
    ),
    jumping,
  })
  const footerHint = ({ action, key, word, main, note }: Hint) => {
    const isCopied = !!action && action === copied
    const label = (
      <span className="label">
        <kbd>{action ? keyFor(action) : key}</kbd> {isCopied ? "copied" : word}
      </span>
    )
    if (note) return <span key={word}>{label}</span>
    return (
      <button
        key={word}
        className={isCopied ? "s2" : main ? "main" : undefined}
        onClick={() => {
          if (!action) press(key!)
          else if (works[action]?.(false) ?? true)
            void run[action](document.body)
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
