import { useEffect, useRef, useState, type ReactNode } from "react"

export function Dialog({
  title,
  confirm,
  danger,
  extra,
  onConfirm,
  onClose,
  children,
}: {
  title: string
  confirm: string
  danger?: boolean
  /** A second action, between Cancel and the main one. */
  extra?: { label: string; run: () => void }
  /** The dialog stays open and shows the message when this fails. */
  onConfirm: (values: Record<string, string>) => Promise<void> | void
  onClose: () => void
  children?: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    dialog.current!.showModal()
    return () => before?.focus()
  }, [])
  return (
    <dialog ref={dialog} onClose={onClose} aria-label={title}>
      <form
        onSubmit={async (event) => {
          event.preventDefault()
          const values = Object.fromEntries(
            new FormData(event.currentTarget),
          ) as Record<string, string>
          setBusy(true)
          setError("")
          try {
            await onConfirm(values)
            onClose()
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e))
            setBusy(false)
          }
        }}
      >
        <h2>{title}</h2>
        {children}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <footer>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          {extra && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                extra.run()
                onClose()
              }}
            >
              {extra.label}
            </button>
          )}
          <button className={danger ? "btn risk" : "btn main"} disabled={busy}>
            {confirm}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
