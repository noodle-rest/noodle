import {
  Check,
  ClipboardList,
  Copy,
  Download,
  ExternalLink,
  File,
} from "lucide-react"
import { useEffect, useState } from "react"
import { formatSize } from "../../../src/ui/format"
import { call, type SendResult } from "../backend/noodle"
import type { ActionName } from "../keyboard/keys"
import type { BodyView } from "./bodyView"
import { ResponseBody } from "./ResponseBody"
import { spaced } from "./units"

type Response = NonNullable<SendResult["response"]>

export interface FileActions {
  view: BodyView
  /** Where the file was saved. */
  saved?: string
  /** What was copied last from this response. */
  copied?: ActionName
  run: Record<
    "save" | "open" | "copy" | "copyDetails" | "switchView",
    () => void
  >
  keyFor: (name: ActionName) => string | undefined
  withKey: (label: string, name: ActionName) => string
}

/** A body that is not only text: a picture, a document, or an unknown file. */
export function FileBody({
  dir,
  id,
  response,
  actions: { view, saved, copied, run, keyFor, withKey },
}: {
  dir: string
  id: string
  response: Response
  actions: FileActions
}) {
  const { contentType, body: text } = response
  const file = response.file!
  const switchLabel = !view.shown
    ? "Show preview"
    : text
      ? "Show source"
      : "Hide preview"
  const copyButton = (
    name: ActionName,
    label: string,
    Icon: typeof Copy,
    onClick: () => void,
  ) => (
    <button
      className="icon-button"
      aria-label={copied === name ? "Copied" : label}
      title={copied === name ? "Copied" : withKey(label, name)}
      onClick={onClick}
    >
      {copied === name ? <Check size={14} /> : <Icon size={14} />}
    </button>
  )
  return (
    <>
      <div className="file-bar">
        <span className="name" title={file.name}>
          {file.name}
        </span>
        <small>{contentType}</small>
        <div>
          {view.canSwitch && (
            <button
              className="btn"
              aria-label={switchLabel}
              onClick={run.switchView}
            >
              {keyFor("response_body_view") && (
                <kbd>{keyFor("response_body_view")}</kbd>
              )}
              {switchLabel}
            </button>
          )}
          {!file.copyError &&
            copyButton(
              "response_copy_body",
              text ? "Copy body" : "Copy as base64",
              Copy,
              run.copy,
            )}
          {copyButton(
            "response_copy_metadata",
            "Copy details",
            ClipboardList,
            run.copyDetails,
          )}
          {saved && (
            <button
              className="btn"
              title={withKey(`Open ${saved}`, "response_open_file")}
              onClick={run.open}
            >
              <ExternalLink size={14} />
              Open
            </button>
          )}
          {file.complete && (
            <button
              className="btn"
              title={withKey("Save to a file", "response_save_file")}
              onClick={run.save}
            >
              <Download size={14} />
              Save
            </button>
          )}
        </div>
      </div>
      {view.shown ? (
        <Preview dir={dir} id={id} response={response} kind={view.kind!} />
      ) : text ? (
        <ResponseBody text={text} headers={response.headers} />
      ) : (
        <div className="empty">
          <File size={22} />
          {!file.complete
            ? "Only a part of this file was received, so it cannot be shown or saved."
            : view.kind
              ? `This file is ${spaced(formatSize(response.size))}. Its preview can take a moment.`
              : "There is no preview for this type of file."}
        </div>
      )}
    </>
  )
}

/** The response is untrusted: a picture runs no scripts, and a PDF opens only as one. */
function Preview({
  dir,
  id,
  response,
  kind,
}: {
  dir: string
  id: string
  response: Response
  kind: "image" | "pdf"
}) {
  const [url, setUrl] = useState<string>()
  const [error, setError] = useState("")
  useEffect(() => {
    let current = true
    let made: string | undefined
    const load = async () => {
      // Browsers never open these addresses as a page, where an SVG runs its scripts.
      const start = `data:${response.contentType}`
      if (response.body)
        return setUrl(
          `${start};charset=utf-8,${encodeURIComponent(response.body)}`,
        )
      const base64 = await call("responseBytes", { dir, id })
      if (!current) return
      if (kind === "image") return setUrl(`${start};base64,${base64}`)
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
      made = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }))
      setUrl(made)
    }
    setError("")
    load().catch((e: Error) => current && setError(e.message))
    return () => {
      current = false
      setUrl(undefined)
      if (made) URL.revokeObjectURL(made)
    }
  }, [dir, id, response, kind])

  if (error) return <p className="empty">{error}</p>
  if (!url)
    return (
      <div className="empty">
        <span className="spinner" />
      </div>
    )
  const name = response.file!.name
  return kind === "pdf" ? (
    // Not in a sandbox, where the engine shows no PDF. The content security policy
    // keeps its links from opening a website in the frame.
    <iframe
      className="preview"
      src={url}
      title={name}
      onLoad={(event) => shareKeys(event.currentTarget)}
    />
  ) : (
    <div className="preview">
      <img
        src={url}
        alt={name}
        onError={() => setError("This image cannot be shown.")}
      />
    </div>
  )
}

/**
 * The document in a frame gets the keys and the focus for itself. This passes them
 * on, so that the shortcuts work there too; other keys still scroll the document.
 * A field of a form keeps its keys, and Escape leaves it.
 */
function shareKeys(frame: HTMLIFrameElement) {
  // Null where the engine shows a PDF with a page of its own, as on Windows.
  const inside = frame.contentDocument?.defaultView
  inside?.addEventListener(
    "keydown",
    (event) => {
      const target = event.target as HTMLElement
      if (target.matches?.("input, textarea, select")) {
        if (event.key === "Escape") target.blur()
        return
      }
      const copy = new KeyboardEvent(event.type, event)
      if (!frame.dispatchEvent(copy)) event.preventDefault()
    },
    true,
  )
  inside?.addEventListener("focus", () =>
    frame.dispatchEvent(new FocusEvent("focusin", { bubbles: true })),
  )
}
