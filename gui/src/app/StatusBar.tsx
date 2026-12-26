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
    current,
    dialog,
    picker,
    menuAt,
    activePane,
    focused,
    jumping,
    requestTab,
    copied,
    keyFor,
    response,
    bodyText,
    dirty,
  } = app
  const footer = footerHints({
    environments: inEditor,
    dirty,
    pane: activePane,
    focus: focused,
    request: !!current,
    collection: !!collection,
    requestTab,
    bodyType: current?.draft.bodyType,
    responseText: !!bodyText,
    overlay: !!(picker || dialog || menuAt),
    jumping,
  })
  const footerHint = ({ action, key, word, main }: Hint) => {
    const isCopied = action === "response_copy_body" && copied === response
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
