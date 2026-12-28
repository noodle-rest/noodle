import { RotateCcw } from "lucide-react"
import { useState, type KeyboardEvent } from "react"
import { Definitions } from "../../../src/ui/keybind"
import { call } from "../backend/noodle"
import { Setting } from "../components/controls"
import {
  ACTION_GROUPS,
  ACTIONS,
  actionNames,
  actionWithKey,
  keyLabel,
  pressedKey,
  usableKey,
  type ActionName,
  type Keys,
} from "../keyboard/keys"
import type { SettingsState } from "./useSettings"

export function KeyboardPage({
  settings,
  keys,
  changed,
}: {
  settings: SettingsState
  keys: Keys
  /** The actions whose key is not the default one. */
  changed: Partial<Record<string, string>>
}) {
  return (
    <>
      {ACTION_GROUPS.map((group) => (
        <section key={group} aria-label={group}>
          <h3 className="heading">{group}</h3>
          <div className="card">
            {actionNames
              .filter((name) => ACTIONS[name][0] === group)
              .map((name) => (
                <KeySetting
                  key={name}
                  name={name}
                  binding={keys[name][0]}
                  keys={keys}
                  isChanged={changed[name] !== undefined}
                  write={settings.write}
                />
              ))}
          </div>
        </section>
      ))}
    </>
  )
}

function KeySetting({
  name,
  binding,
  keys,
  isChanged,
  write,
}: {
  name: ActionName
  binding?: string
  keys: Keys
  isChanged: boolean
  write: SettingsState["write"]
}) {
  const [isWaiting, setIsWaiting] = useState(false)
  const [error, setError] = useState("")
  const label = ACTIONS[name][1]
  const save = (key?: string) => {
    setError("")
    write(() => call("saveKeybind", { name, key })).catch((error: Error) =>
      setError(error.message),
    )
  }
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (!isWaiting) return
    event.preventDefault()
    if (/^(Shift|Control|Alt|Meta|AltGraph)$/.test(event.key)) return
    setIsWaiting(false)
    // The row, so that the arrows go on from here.
    event.currentTarget.closest<HTMLElement>(".setting")!.focus()
    if (event.key === "Escape") return
    const key = pressedKey(event.nativeEvent, false)
    if (!key || !usableKey(key))
      return setError("This key cannot be used. Add Ctrl or Alt.")
    if (key === binding) return
    // Noodle knows only where the terminal app uses each key.
    const other = actionWithKey(key, name, keys)
    if (other) setError(`Already used by "${ACTIONS[other][1]}"`)
    else save(key)
  }
  return (
    <Setting label={label} help={error || undefined} warn>
      {(props) =>
        Definitions[name].fixed ? (
          <span className="fixed-key">
            <kbd>{binding && keyLabel(binding)}</kbd>
          </span>
        ) : (
          <div className="actions">
            <button
              {...props}
              className="btn key"
              aria-label={`${label}: ${
                isWaiting
                  ? "press a key"
                  : binding
                    ? keyLabel(binding)
                    : "not set"
              }`}
              // Its next key is for this button, not for the window.
              data-captures={isWaiting || undefined}
              onClick={({ currentTarget }) => {
                currentTarget.focus() // Safari's engine does not focus a clicked button.
                setError("")
                setIsWaiting(true)
              }}
              onBlur={() => setIsWaiting(false)}
              onKeyDown={onKeyDown}
            >
              {isWaiting ? (
                "Press a key…"
              ) : binding ? (
                <kbd>{keyLabel(binding)}</kbd>
              ) : (
                "Not set"
              )}
            </button>
            {isChanged && (
              <button
                className="icon-button remove"
                aria-label={`Reset ${label}`}
                title="Back to the default key"
                tabIndex={-1}
                onClick={() => save()}
              >
                <RotateCcw size={13} />
              </button>
            )}
          </div>
        )
      }
    </Setting>
  )
}
