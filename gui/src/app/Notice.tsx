import { X } from "lucide-react"
import { useRef } from "react"
import { useExit } from "../components/useExit"

/** A message over the panes. */
export function Notice({
  text,
  error,
  onDismiss,
}: {
  text: string
  error?: boolean
  onDismiss: () => void
}) {
  const notice = useRef<HTMLDivElement>(null)
  useExit(notice)
  return (
    <div
      ref={notice}
      className={error ? "notice error" : "notice"}
      role={error ? "alert" : "status"}
    >
      {text}
      <button className="icon-button" aria-label="Dismiss" onClick={onDismiss}>
        <X size={14} />
      </button>
    </div>
  )
}
