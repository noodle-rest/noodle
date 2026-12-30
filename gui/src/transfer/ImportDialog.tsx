import {
  CircleAlert,
  FileDown,
  Folder,
  FolderOpen,
  Layers,
  TriangleAlert,
} from "lucide-react"
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react"
import { isImportUrl } from "../../../src/importUrl"
import {
  call,
  onFileDrag,
  pickFile,
  previewImport,
  type ImportPreview,
} from "../backend/noodle"
import { Choice } from "../components/controls"
import { Dialog } from "../components/Dialog"
import { ErrorMessage } from "../components/Message"
import { shortMethod } from "../components/Palette"
import { PathInput } from "../editor/PathInput"
import { importRows, type ImportRow } from "./importRows"

type Into = "new" | "current"
interface Target {
  into: Into
  /** Where a new collection goes; undefined until noodle chose it. */
  folder?: string
}

const FORMATS: Record<string, string> = {
  openapi: "OpenAPI",
  swagger: "Swagger",
  postman: "Postman",
  insomnia: "Insomnia",
}

/** Takes a file or a link, then shows what it holds before anything is written. */
export function ImportDialog({
  dir,
  onImport,
  onClose,
}: {
  /** The open collection. */
  dir: string
  onImport: (plan: number) => Promise<void>
  onClose: () => void
}) {
  /** The text of the source, which can differ from what was read. */
  const [source, setSource] = useState("")
  const [target, setTarget] = useState<Target>({ into: "new" })
  const [preview, setPreview] = useState<ImportPreview>()
  /** What the preview is about. */
  const [shown, setShown] = useState<Target & { source: string }>()
  const [downloading, setDownloading] = useState(false)
  /** Why the source cannot be read, or why it cannot be written there. */
  const [error, setError] = useState<{ title?: string; text: string }>()
  const [over, setOver] = useState(false)
  const reading = useRef<{
    id: number
    again: boolean
    done: Promise<ImportPreview | undefined>
  }>(undefined)
  const body = useRef<HTMLDivElement>(null)
  const link = useRef<HTMLInputElement>(null)

  const stop = () => {
    if (reading.current) void call("cancel", { id: reading.current.id })
    reading.current = undefined
    setDownloading(false)
  }
  useEffect(() => stop, [])

  /** Shows what a source holds. `again` when only the target changed. */
  const read = (from: string, next: Target = target, again = false) => {
    stop()
    setError(undefined)
    if (!from.trim()) return
    const isLink = isImportUrl(from.trim())
    if (!again && isLink) {
      setPreview(undefined)
      setDownloading(true)
    }
    const { id, result } = previewImport({
      source: from,
      ...(dir && { dir }),
      ...next,
      again,
    })
    const done = result.then(
      (answer) => {
        if (reading.current?.id !== id) return
        // What was typed meanwhile stays, and is read when it is complete.
        setSource((now) => now || from)
        setTarget(({ folder }) => ({
          into: next.into,
          folder: folder === next.folder ? answer.folder : folder,
        }))
        setShown({ into: next.into, folder: answer.folder, source: from })
        setPreview(answer)
        return answer
      },
      ({ message }: Error) => {
        if (reading.current?.id !== id) return
        if (again) return void setError({ text: message })
        setPreview(undefined)
        // A chosen file has no text to correct.
        const what = isLink ? "link" : "file"
        setError({
          title: `This ${what} could not be imported`,
          text: message,
        })
      },
    )
    reading.current = { id, again, done }
    void done.finally(() => {
      if (reading.current?.id !== id) return
      reading.current = undefined
      setDownloading(false)
    })
  }
  const readFile = (path: string) => {
    setSource("")
    read(path)
  }

  const latest = useRef({ read, readFile, source, folder: target.folder })
  latest.current = { read, readFile, source, folder: target.folder }
  useEffect(
    () =>
      onFileDrag(({ over, path }) => {
        setOver(over)
        if (path)
          call("shortPath", { path, setting: "file" }).then(
            (path) => latest.current.readFile(path),
            ({ message }: Error) => setError({ text: message }),
          )
      }),
    [],
  )
  const hasPreview = !!preview
  const wasShown = useRef(false)
  useEffect(() => {
    // Only the window has the focus, except to correct a source that failed.
    if (wasShown.current && !hasPreview) link.current!.focus()
    else body.current!.closest("dialog")!.focus()
    wasShown.current = hasPreview
  }, [hasPreview])

  // A link can be pasted anywhere in the window, not only in its field.
  useEffect(() => {
    if (hasPreview || downloading) return
    const paste = (event: ClipboardEvent) => {
      const text = event.clipboardData?.getData("text").trim() ?? ""
      if (!isImportUrl(text)) return
      event.preventDefault()
      setSource(text)
      latest.current.read(text)
    }
    // Without this, WebKit turns Paste off in the menu while no text has the focus.
    const allow = (event: Event) => event.preventDefault()
    document.addEventListener("paste", paste)
    document.addEventListener("beforepaste", allow)
    return () => {
      document.removeEventListener("paste", paste)
      document.removeEventListener("beforepaste", allow)
    }
  }, [hasPreview, downloading])

  /** Reads what was typed in the form, when the text is complete. */
  const commit = (text = { source, folder: target.folder }) => {
    if (!shown || !preview) return
    if (text.source !== shown.source) read(text.source)
    else if (text.folder !== shown.folder || target.into !== shown.into)
      read(shown.source, { ...target, folder: text.folder }, true)
  }
  const pathField = (
    label: string,
    setting: "file" | "folder",
    value: string,
    change: (value: string) => void,
    note?: string,
  ) => (
    <div className="form-row">
      <span>{label}</span>
      <div>
        <div className="field" onBlur={() => commit()}>
          <PathInput
            setting={setting}
            label={label}
            value={value}
            onChange={(text) => {
              change(text)
              // A choice in the dialog of the system is complete at once.
              if (document.activeElement?.closest(".cm-content")) return
              const typed = { source, folder: target.folder }
              commit({
                ...typed,
                [setting === "file" ? "source" : "folder"]: text,
              })
            }}
          />
        </div>
        {note && <small>{note}</small>}
      </div>
    </div>
  )

  const { rows, rest } = useMemo(
    () => importRows(preview?.tree ?? [], preview?.warnings ?? []),
    [preview],
  )
  const problem = error?.text ?? preview?.error

  return (
    <Dialog
      title="Import collection"
      className={preview ? "import" : "import start"}
      confirm={preview && "Import"}
      note={
        preview && (
          <small>
            {FORMATS[preview.format] ?? preview.format}: {preview.counts}
          </small>
        )
      }
      onClose={onClose}
      onConfirm={async () => {
        if (!preview || !shown) {
          if (!downloading) read(source)
          return false
        }
        // Another source shows first what it holds.
        if (source !== shown.source || reading.current?.again === false) {
          commit()
          return false
        }
        commit()
        const ready = reading.current ? await reading.current.done : preview
        if (!ready || ready.error) return false
        // Another text typed meanwhile is not what this would import.
        const now = latest.current
        if (
          now.source !== source ||
          ![target.folder, ready.folder].includes(now.folder)
        )
          return false
        await onImport(ready.plan)
      }}
    >
      {preview ? (
        <div ref={body} className="halves">
          <div>
            {pathField(
              "Source",
              "file",
              source,
              setSource,
              "A file or link: OpenAPI, Swagger, Postman, or Insomnia",
            )}
            {dir && (
              <div className="form-row">
                <span id="import-into-label">Into</span>
                <Choice
                  id="import-into"
                  options={[
                    { id: "new", label: "New collection" },
                    { id: "current", label: "This collection" },
                  ]}
                  value={target.into}
                  onChange={(into) => {
                    const next = { ...target, into }
                    setTarget(next)
                    // Another source can be typed, but not read yet.
                    read(source, next, source === shown!.source)
                  }}
                />
              </div>
            )}
            {target.into === "new" &&
              pathField(
                "Folder",
                "folder",
                target.folder ?? "",
                (folder) => setTarget((all) => ({ ...all, folder })),
                `Creates ${preview.creates}`,
              )}
            {problem && <ErrorMessage text={problem} />}
          </div>
          <div className="scroll" tabIndex={0} aria-label="What is imported">
            <Rows rows={rows} />
            <ul>
              {preview.environments.map((name) => (
                <li key={name} className="item">
                  <Layers size={14} />
                  <span className="name">{name}</span>
                  <small>environment</small>
                </li>
              ))}
              {rest.map((text, index) => (
                <li key={index} className="item note">
                  <TriangleAlert size={14} />
                  <small>{text}</small>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : (
        <div ref={body} className="drop" data-over={over || undefined}>
          <button
            type="button"
            className="hit"
            aria-label="Choose a file"
            disabled={downloading}
            onClick={() =>
              pickFile(undefined, "file").then(
                (path) => path && readFile(path),
                ({ message }: Error) => setError({ text: message }),
              )
            }
          />
          {over ? (
            <Message
              icon={<FileDown size={32} strokeWidth={1.25} />}
              title="Drop it to see what is inside"
              text="OpenAPI, Swagger, Postman, or Insomnia"
            />
          ) : downloading ? (
            <Message
              icon={<span className="spinner" />}
              title="Downloading…"
              text={URL.parse(source.trim())?.host ?? ""}
            />
          ) : error ? (
            <Message
              alert
              icon={<CircleAlert size={32} strokeWidth={1.25} />}
              title={error.title ?? "This file could not be imported"}
              text={error.text}
            />
          ) : (
            <Message
              icon={<FileDown size={32} strokeWidth={1.25} />}
              title="Drop a file here, or click to choose one"
              text="OpenAPI, Swagger, Postman, or Insomnia"
            />
          )}
          <div className="field">
            <input
              ref={link}
              aria-label="Link or path"
              placeholder="Or paste a link"
              autoComplete="off"
              spellCheck={false}
              readOnly={downloading}
              value={source}
              onChange={({ target }) => setSource(target.value)}
            />
            {downloading ? (
              <button
                // Not the same element as the other one, which would then submit.
                key="cancel"
                type="button"
                onClick={() => {
                  stop()
                  link.current!.focus()
                }}
              >
                Cancel
              </button>
            ) : (
              source.trim() && (
                <button
                  key="open"
                  className="keyed"
                  aria-label="Open"
                  title="Open"
                >
                  <kbd>↵</kbd>
                </button>
              )
            )}
          </div>
        </div>
      )}
    </Dialog>
  )
}

const Message = ({
  icon,
  title,
  text,
  alert,
}: {
  icon: ReactNode
  title: string
  text: string
  alert?: boolean
}) => (
  <div className="drop-text" role={alert ? "alert" : "status"}>
    {icon}
    <b>{title}</b>
    <small>{text}</small>
  </div>
)

/** What an import, or a folder, has inside. */
export const Rows = ({
  rows,
  depth = 0,
}: {
  rows: ImportRow[]
  depth?: number
}) => (
  <ul style={{ "--depth": depth } as CSSProperties}>
    {rows.map(({ name, method, children, notes, skipped }, index) => (
      <li key={index}>
        <div className={skipped ? "item skipped" : "item"}>
          {children ? (
            children.length ? (
              <FolderOpen size={14} />
            ) : (
              <Folder size={14} />
            )
          ) : (
            <span className={`method ${method ?? ""}`}>
              {method && shortMethod(method)}
            </span>
          )}
          <span className="name" title={name}>
            {name}
          </span>
          {notes.length > 0 && <TriangleAlert size={14} className="warn" />}
        </div>
        {notes.map((note, at) => (
          <small key={at}>{note}</small>
        ))}
        {!!children?.length && <Rows rows={children} depth={depth + 1} />}
      </li>
    ))}
  </ul>
)
