import { X } from "lucide-react"
import { useRef } from "react"
import { useExit } from "../components/useExit"
import type { AppState } from "./useAppState"

/** What the app says now, over the panes or in the window of the settings. */
export const AppNotice = ({ app }: { app: AppState }) =>
  app.shownNotice && (
    <Notice
      {...app.shownNotice}
      onDismiss={() =>
        app.notice
          ? app.setNotice(undefined)
          : app.setDismissed(app.settings.keybindError)
      }
    />
  )

function Notice({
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
      <button
        type="button"
        className="icon-button"
        aria-label="Dismiss"
        onClick={onDismiss}
      >
        <X size={14} />
      </button>
    </div>
  )
}
