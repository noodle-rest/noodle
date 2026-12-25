import { useEffect, useRef } from "react"
import { ACTIONS, actionNames, keyLabel, type Keys } from "./keys"
import { isMac } from "./platform"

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
    dialog.current!.showModal()
    // Opening focuses Close, which scrolls a small window to the end.
    dialog.current!.scrollTop = 0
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
