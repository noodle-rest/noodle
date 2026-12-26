import { Dialog } from "../components/Dialog"
import { FOLD_KEY } from "../keyboard/footer"
import { ACTIONS, actionNames, keyLabel, type Keys } from "../keyboard/keys"
import { isMac } from "../platform"

// Fixed, like in the terminal app.
const MOVES = [
  ["Next or previous pane", "Tab", "⇧Tab"],
  ["Move in a list", "↑", "↓"],
  ["Change tab, or open a folder", "←", "→"],
  ["Edit the row, or keep the edit", "↵"],
  ["Turn the row on or off", "Space"],
  ["Cancel, or go to the sidebar", "Esc"],
  ["Fold or unfold the text", FOLD_KEY],
]
// In this order, the columns get about the same height.
const groups = ["General", "Environments", "Request", "View", "Navigation"]

export function Shortcuts({
  keys,
  onClose,
}: {
  keys: Keys
  onClose: () => void
}) {
  return (
    <Dialog
      title="Keyboard shortcuts"
      className="shortcuts"
      onClose={onClose}
      note={
        <p className="hint">
          Change them in the terminal app, in Settings, Keyboard.
          {isMac && " Ctrl there is ⌘ here."}
        </p>
      }
    >
      {/* It has the focus, so that the keys scroll it from its start. */}
      <div className="scroll" tabIndex={0} autoFocus>
        <div className="columns">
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
        </div>
      </div>
    </Dialog>
  )
}
