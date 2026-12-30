import { Lock, LockOpen } from "lucide-react"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { Select } from "../components/controls"
import { ErrorMessage } from "../components/Message"
import { useExit } from "../components/useExit"
import { tabThrough } from "../keyboard/navigation"
import { colorOf } from "./colors"
import type { Environments } from "./useEnvironments"

const EDGE = 8

/** Asks for the value of a variable that has none, under the place that uses it. */
export function DefineVariable({
  name,
  at,
  environments,
  active,
  onSave,
  onClose,
}: {
  name: string
  at: DOMRect
  environments: { name: string; color?: string; variables?: string[] }[]
  active: string
  onSave: Environments["define"]
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useExit(dialog)
  const [secret, setSecret] = useState(false)
  const [target, setTarget] = useState(active)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const before = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    before.current = document.activeElement as HTMLElement | null
    const { style } = dialog.current!
    dialog.current!.showModal()
    const { offsetWidth, offsetHeight } = dialog.current!
    const below = at.bottom + EDGE
    const top =
      below + offsetHeight > innerHeight - EDGE
        ? at.top - EDGE - offsetHeight
        : below
    style.left = `${Math.max(EDGE, Math.min(at.left - 14, innerWidth - offsetWidth - EDGE))}px`
    style.top = `${Math.max(EDGE, top)}px`
  }, [])
  // Once it is gone: until then nothing outside it can have the focus.
  useEffect(() => () => before.current?.focus(), [])
  const type = secret ? "Secret" : "Plain"
  return (
    <dialog
      ref={dialog}
      className="define"
      aria-label={`Set ${name}`}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClose={onClose}
      onMouseDown={(event) => event.target === dialog.current && onClose()}
      onKeyDown={(event) => {
        // Not in the list of the environments, which is a dialog of its own.
        if (event.key !== "Tab" || event.defaultPrevented) return
        event.preventDefault()
        tabThrough(dialog.current!, event.shiftKey)
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (busy) return
          const value = String(new FormData(event.currentTarget).get("value"))
          setBusy(true)
          onSave(target, name, {
            value,
            type: secret ? "secret" : "text",
          }).then(onClose, (error: Error) => {
            setError(error.message)
            setBusy(false)
          })
        }}
      >
        <p>
          <code className="part-variable">{name}</code> has no value
        </p>
        <div className="line">
          <label htmlFor="define-value">Value</label>
          <input
            id="define-value"
            className="field mono"
            name="value"
            type={secret ? "password" : "text"}
            autoComplete="off"
            spellCheck={false}
            required={secret}
            ref={(input) => input?.setAttribute("autofocus", "")}
          />
          <button
            type="button"
            className={secret ? "icon-button secret" : "icon-button"}
            aria-label={`Type: ${type}`}
            title={type}
            onClick={() => setSecret(!secret)}
          >
            {secret ? <Lock size={14} /> : <LockOpen size={14} />}
          </button>
        </div>
        <div className="line">
          <label htmlFor="define-target">Save in</label>
          <Select
            id="define-target"
            options={environments
              // The others have a value, which this would replace.
              .filter(({ variables }) => !variables?.includes(name))
              .map(({ name, color }) => ({
                id: name,
                label: name,
                dot: colorOf(color),
              }))}
            value={target}
            onChange={setTarget}
          />
        </div>
        {error && <ErrorMessage text={error} />}
        <footer>
          <button type="button" className="btn" onClick={onClose}>
            <kbd>Esc</kbd>
            Cancel
          </button>
          <button className="btn main" disabled={busy}>
            <kbd>↵</kbd>
            Save
          </button>
        </footer>
      </form>
    </dialog>
  )
}
