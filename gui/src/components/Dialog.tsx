import { X } from "lucide-react"
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { keyLabel } from "../keyboard/keys"
import { isTyping, tabThrough } from "../keyboard/navigation"
import { ErrorMessage } from "./Message"
import { useExit } from "./useExit"

/** Every modal of the app. */
export function Dialog({
  title,
  className,
  note,
  confirm,
  danger,
  extra,
  keys,
  onConfirm,
  onClose,
  children,
}: {
  title: string
  className?: string
  /** A text beside the buttons. */
  note?: ReactNode
  /** The main action; without it, the modal only shows something. */
  confirm?: string
  /** A question instead of a form: its keys are Y and N, like in the terminal app. */
  danger?: boolean
  /** A second action, between Cancel and the main one. */
  extra?: { label: string; run: () => void }
  /** What single keys do, outside texts. */
  keys?: Record<string, () => void>
  /** The dialog stays open when this returns false, or fails, which shows the message. */
  onConfirm?: (
    values: Record<string, string>,
  ) => Promise<void | false> | void | false
  onClose: () => void
  children?: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useExit(dialog)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  /** At once, for a second Enter or Escape before the next render. */
  const working = useRef(false)
  const [no, yes] = danger ? ["N", "Y"] : ["Esc", keyLabel("ctrl+s")]
  const before = useRef<HTMLElement>(null)
  // Before the effects of what is inside, which can then set the focus.
  useLayoutEffect(() => {
    before.current = document.activeElement as HTMLElement | null
    dialog.current!.showModal()
  }, [])
  // Once it is gone: until then nothing outside it can have the focus.
  useEffect(() => () => before.current?.focus(), [])
  // Not while it works: the action would finish behind whatever came next.
  const cancel = () => working.current || onClose()
  return (
    <dialog
      ref={dialog}
      onCancel={(event) => {
        event.preventDefault()
        cancel()
      }}
      // A browser closes it anyway at the second Escape.
      onClose={() =>
        working.current ? dialog.current!.showModal() : onClose()
      }
      className={className}
      aria-label={title}
      onKeyDown={(event) => {
        // The list of a select is a dialog too, inside this one.
        const own = (event.target as Element).closest("dialog")
        if (own !== dialog.current || event.altKey) return
        const key = event.key.toLowerCase()
        const withCtrl = event.ctrlKey || event.metaKey
        // Not when it takes a completion. With single keys for its buttons, Tab
        // goes straight to what can be read.
        if (key === "tab" && !keys && !withCtrl && !event.defaultPrevented) {
          event.preventDefault()
          return tabThrough(dialog.current!, event.shiftKey)
        }
        const target = event.target as Element
        // In a text to read, the arrows move its own cursor, and in a list its rows.
        const taken =
          isTyping(target) ||
          (key.startsWith("arrow") && target.closest(".cm-content")) ||
          (/^arrow(up|down)$/.test(key) && target.closest(".stream-list"))
        if (!withCtrl && keys?.[key] && !taken) {
          event.preventDefault()
          return event.repeat ? undefined : keys[key]()
        }
        if (danger && !withCtrl && key === "n") {
          // Closing focuses the text behind it, which would get the letter.
          event.preventDefault()
          return cancel()
        }
        if (danger ? withCtrl || key !== "y" : !withCtrl || key !== "s") return
        event.preventDefault()
        if (confirm && !event.repeat)
          dialog.current!.querySelector("form")!.requestSubmit()
      }}
    >
      <form
        onSubmit={async (event) => {
          event.preventDefault()
          if (working.current) return
          const values = Object.fromEntries(
            new FormData(event.currentTarget),
          ) as Record<string, string>
          working.current = true
          setBusy(true)
          setError("")
          try {
            if ((await onConfirm?.(values)) === false) setBusy(false)
            else onClose()
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e))
            setBusy(false)
          } finally {
            working.current = false
          }
        }}
      >
        <h2>{title}</h2>
        {children}
        {error && <ErrorMessage text={error} />}
        <footer>
          {note}
          {confirm ? (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={onClose}
            >
              <kbd>{no}</kbd>
              Cancel
            </button>
          ) : (
            <button
              type="button"
              className="outline keyed"
              aria-label="Close"
              title="Close"
              onClick={onClose}
            >
              <X size={14} />
              <kbd>{no}</kbd>
            </button>
          )}
          {extra && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => {
                extra.run()
                onClose()
              }}
            >
              {extra.label}
            </button>
          )}
          {confirm && (
            <button
              className={danger ? "btn risk" : "btn main"}
              disabled={busy}
            >
              <kbd>{yes}</kbd>
              {confirm}
            </button>
          )}
        </footer>
      </form>
    </dialog>
  )
}

/** The name in a form, under `name`. */
export const NameField = ({
  value = "",
  onChange,
}: {
  value?: string
  onChange?: (name: string) => void
}) => (
  <label>
    <span>Name</span>
    <input
      className="field"
      name="name"
      defaultValue={value}
      onChange={(event) => onChange?.(event.target.value)}
      required
      // React leaves the attribute out, and the dialog then focuses its first control.
      ref={(input) => input?.setAttribute("autofocus", "")}
    />
  </label>
)
