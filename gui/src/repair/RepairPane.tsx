import { useEffect, useRef } from "react"
import { ExternalLink, Trash2 } from "lucide-react"
import type { AppState } from "../app/useAppState"
import { Message } from "../components/Message"
import { YamlEditor } from "../editor/YamlEditor"
import { enterPane } from "../keyboard/navigation"
import { ownerOf } from "./files"

/** A YAML file that noodle cannot read, in the place of its request or folder. */
export function RepairPane({ app }: { app: AppState }) {
  const { repair, dir, variables, openInEditor, withKey, setDialog } = app
  const { current, error, type } = repair
  const file = repair.file!
  const { kind } = ownerOf(file)
  const pane = useRef<HTMLElement>(null)
  const isLoaded = !!current
  useEffect(() => {
    // The pane got the focus before it had the text.
    if (isLoaded && document.activeElement === pane.current)
      enterPane("request")
  }, [file, isLoaded])
  return (
    <section
      ref={pane}
      className="pane"
      data-pane="request"
      aria-label="File"
      tabIndex={-1}
    >
      <div className="file-head">
        <span className="instead mono" title={file}>
          {file}
        </span>
        <button
          className="icon-button"
          aria-label="Open in editor"
          title="Open in editor"
          onClick={() => openInEditor({ dir, path: file })}
        >
          <ExternalLink size={14} />
        </button>
        {kind !== "settings" && (
          <button
            className="icon-button"
            aria-label="Delete"
            title={withKey("Delete", "request_delete")}
            onClick={() => setDialog("delete")}
          >
            <Trash2 size={14} />
          </button>
        )}
      </div>
      {kind === "settings" && (
        <Message title="Nothing can be sent until this file is fixed">
          It has the auth, proxy, and certificates of the collection.
        </Message>
      )}
      {current ? (
        <YamlEditor
          key={file}
          kind={kind === "settings" ? undefined : kind}
          yaml={{ text: current.draft, problem: current.problem, type }}
          dir={dir}
          variables={variables}
        />
      ) : error ? (
        <p className="error" role="alert">
          {error}
        </p>
      ) : (
        <p className="empty">Loading…</p>
      )}
    </section>
  )
}
