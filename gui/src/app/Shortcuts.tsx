import { Dialog } from "../components/Dialog"
import { DEFINE_KEY, FOLD_KEY, SELECT_ALL_KEY } from "../keyboard/footer"
import {
  ACTION_GROUPS,
  ACTIONS,
  actionNames,
  FORMAT_KEYS,
  keyLabel,
  type Keys,
} from "../keyboard/keys"
import { isMac } from "../platform"

// Fixed, like in the terminal app.
const MOVES = [
  ["Next or previous pane", "Tab", "⇧Tab"],
  ["Move in a list", "↑", "↓"],
  ["Change tab, or open a folder", "←", "→"],
  ["Move a request or folder", keyLabel("alt+up"), keyLabel("alt+down")],
  [
    "Move it out of or into a folder",
    keyLabel("alt+left"),
    keyLabel("alt+right"),
  ],
  ["Edit the row, or keep the edit", "↵"],
  ["Turn the row on or off", "Space"],
  ["Select all requests of a run", SELECT_ALL_KEY],
  ["Cancel, or go to the sidebar", "Esc"],
  ["Fold or unfold the text", FOLD_KEY],
  ["Set the variable at the cursor", DEFINE_KEY],
  ["Check the value at the cursor of a response", "A"],
  ["Select or compare in the Timeline", "Space", "C"],
  ["Larger or smaller text", keyLabel("ctrl++"), keyLabel("ctrl+-")],
  [
    "Bold or italic documentation",
    keyLabel(FORMAT_KEYS.bold),
    keyLabel(FORMAT_KEYS.italic),
  ],
  // On a Mac, the menu shows it.
  ...(isMac ? [] : [["Quit", keyLabel("ctrl+q")]]),
]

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
        <p className="hint">Change them in the settings, under Keyboard.</p>
      }
    >
      {/* It has the focus, so that the keys scroll it from its start. */}
      <div className="scroll" tabIndex={0} autoFocus>
        <div className="columns">
          {ACTION_GROUPS.map((group) => (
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
