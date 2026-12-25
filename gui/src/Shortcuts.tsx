import { useEffect, useRef } from "react"
import { FOLD_KEY } from "./footer"
import { ACTIONS, actionNames, keyLabel, type Keys } from "./keys"
import { isMac } from "./platform"

// Fixed, like in the terminal app.
const MOVES = [
  ["Next or previous pane", "Tab", "⇧Tab"],
  ["Move in a list", "↑", "↓"],
  ["Next or previous tab, or open a folder", "←", "→"],
  ["Edit the selected row, or keep the edit", "↵"],
  ["Turn the selected row on or off", "Space"],
  ["Cancel the edit, or go back to the sidebar", "Esc"],
  ["Fold or unfold the text at the cursor", FOLD_KEY],
]
const groups = [...new Set(actionNames.map((name) => ACTIONS[name][0]))]

export function Shortcuts({
  keys,
  onClose,
}: {
  keys: Keys
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    dialog.current!.showModal()
    // Opening focuses Close, which scrolls a small window to the end.
    dialog.current!.scrollTop = 0
    return () => before?.focus()
  }, [])
  return (
    <dialog
      ref={dialog}
      className="shortcuts"
      aria-label="Keyboard shortcuts"
      onClose={onClose}
    >
      <h2>Keyboard shortcuts</h2>
      {groups.map((group) => (
        <section key={group}>
          <h3>{group}</h3>
          <dl>
            {actionNames
              .filter((name) => ACTIONS[name][0] === group)
              .map((name) => (
                <div key={name}>
                  <dt>{ACTIONS[name][1]}</dt>
                  <dd>
                    {keys[name].map((key) => (
                      <kbd key={key}>{keyLabel(key)}</kbd>
                    ))}
                    {!keys[name].length && "Not set"}
                  </dd>
                </div>
              ))}
            {group === "Navigation" &&
              MOVES.map(([label, ...keys]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    {keys.map((key) => (
                      <kbd key={key}>{key}</kbd>
                    ))}
                  </dd>
                </div>
              ))}
          </dl>
        </section>
      ))}
      <footer>
        <p className="hint">
          Change them in the terminal app, in Settings, Keyboard.
          {isMac && " Ctrl there is ⌘ here."}
        </p>
        <button className="btn" onClick={onClose}>
          Close
        </button>
      </footer>
    </dialog>
  )
}
