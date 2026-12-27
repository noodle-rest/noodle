import { File } from "lucide-react"
import { useEffect, useState } from "react"
import { formatSize } from "../../../src/ui/format"
import { call, type SendResult } from "../backend/noodle"
import type { BodyView } from "./bodyView"
import { ResponseBody } from "./ResponseBody"
import { spaced } from "./units"

type Response = NonNullable<SendResult["response"]>

/** A body that is not only text: a picture, a document, or an unknown file. */
export function FileBody({
  dir,
  id,
  response,
  view,
}: {
  dir: string
  id: string
  response: Response
  view: BodyView
}) {
  const { contentType } = response
  const file = response.file!
  return (
    <>
      <div className="file-bar">
        <span className="name" title={file.name}>
          {file.name}
        </span>
        <small>{contentType}</small>
      </div>
      {view.preview ? (
        <Preview dir={dir} id={id} response={response} kind={view.kind!} />
      ) : view.text ? (
        <ResponseBody
          text={view.text}
          raw={response.body}
          headers={response.headers}
        />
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
