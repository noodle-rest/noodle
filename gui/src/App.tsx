import { useEffect, useRef, useState } from "react"
import {
  cancelRequest,
  inspectCollection,
  listCollections,
  runRequest,
  type Collection,
  type RunResult,
  type TreeItem,
} from "./noodle"
import { ResponseBody } from "./ResponseBody"
import { filterTree, findRequest } from "./tree"

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

const baseName = (path: string) => path.split(/[\\/]/).pop() || path

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function App() {
  const [collections, setCollections] = useState<string[] | null>(null)
  const [dir, setDir] = useState("")
  const [collection, setCollection] = useState<Collection | null>(null)
  const [loadError, setLoadError] = useState("")
  const [env, setEnv] = useState("")
  const [query, setQuery] = useState("")
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [results, setResults] = useState<Record<string, RunResult | string>>({})
  const [sending, setSending] = useState<string | null>(null)
  const search = useRef<HTMLInputElement>(null)

  useEffect(() => {
    listCollections().then(
      (paths) => {
        setCollections(paths)
        setDir(paths[0] ?? "")
      },
      (error) => setLoadError(message(error)),
    )
  }, [])

  useEffect(() => {
    if (!dir) return
    let current = true
    setCollection(null)
    setLoadError("")
    setSelectedId(null)
    setQuery("")
    setClosed(new Set())
    inspectCollection(dir).then(
      (loaded) => {
        if (!current) return
        setCollection(loaded)
        setEnv(loaded.settings.environment ?? "")
      },
      (error) => current && setLoadError(message(error)),
    )
    return () => {
      current = false
    }
  }, [dir])

  const request = findRequest(collection?.tree ?? [], selectedId)
  const keyOf = (id: string) => `${dir}\n${id}`
  const result = request && results[keyOf(request.id)]

  async function send() {
    if (!request || sending) return
    const key = keyOf(request.id)
    setSending(key)
    const outcome = await runRequest(dir, request.id, env).catch(message)
    setResults((all) => ({ ...all, [key]: outcome }))
    setSending(null)
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.metaKey && !event.ctrlKey) return
      if (event.key === "Enter") {
        event.preventDefault()
        void send()
      } else if (
        event.key === "f" &&
        // Inside the response, the editor's own search handles it.
        !(event.target as Element).closest?.(".editor")
      ) {
        event.preventDefault()
        search.current?.select()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  })

  const toggle = (path: string) =>
    setClosed((previous) => {
      const next = new Set(previous)
      if (!next.delete(path)) next.add(path)
      return next
    })

  const renderTree = (items: TreeItem[]) => (
    <ul>
      {items.map((item) => {
        if (item.type === "request")
          return (
            <li key={item.id}>
              <button
                className="row"
                aria-current={item.id === selectedId}
                title={item.id}
                onClick={() => setSelectedId(item.id)}
              >
                <span className={`method ${item.method}`}>{item.method}</span>
                <span className="name">{item.name}</span>
              </button>
            </li>
          )
        const open = query.trim() !== "" || !closed.has(item.path)
        return (
          <li key={item.path}>
            <button
              className="row folder"
              aria-expanded={open}
              onClick={() => toggle(item.path)}
            >
              <span className="chevron" aria-hidden />
              <span className="name">{item.name}</span>
            </button>
            {open && renderTree(item.children)}
          </li>
        )
      })}
    </ul>
  )

  const visible = filterTree(collection?.tree ?? [], query)

  return (
    <div className="app">
      <aside>
        <select
          aria-label="Collection"
          value={dir}
          title={dir}
          onChange={(event) => setDir(event.target.value)}
        >
          {collections?.map((path) => (
            <option key={path} value={path}>
              {baseName(path)}
            </option>
          ))}
        </select>
        <input
          ref={search}
          type="search"
          aria-label="Search requests"
          placeholder="Search requests"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <nav aria-label="Requests">
          {loadError && (
            <p className="error" role="alert">
              {loadError}
            </p>
          )}
          {collections?.length === 0 && (
            <p className="hint">
              No collections yet. Run <code>noodle collection create</code>,
              then reopen this window.
            </p>
          )}
          {dir && !collection && !loadError && (
            <p className="hint">Loading requests…</p>
          )}
          {collection && !visible.length && (
            <p className="hint">
              {query.trim() ? "No matching requests." : "No requests here."}
            </p>
          )}
          {renderTree(visible)}
        </nav>
      </aside>

      <main>
        {request ? (
          <>
            <header>
              <div className="title">
                <h1>{request.name}</h1>
                {request.description && <p>{request.description}</p>}
              </div>
              <div className="bar">
                <div className="url">
                  <span className={`method ${request.method}`}>
                    {request.method}
                  </span>
                  <code>{request.url}</code>
                </div>
                <select
                  aria-label="Environment"
                  value={env}
                  onChange={(event) => setEnv(event.target.value)}
                >
                  {!collection?.settings.environment && (
                    <option value="">No environment</option>
                  )}
                  {collection?.environments.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
                {sending ? (
                  <button
                    className="cancel"
                    onClick={() => void cancelRequest()}
                  >
                    Cancel
                  </button>
                ) : (
                  <button className="send" onClick={() => void send()}>
                    Send
                  </button>
                )}
              </div>
            </header>
            <ResponsePane
              key={keyOf(request.id)}
              result={result}
              sending={sending === keyOf(request.id)}
            />
          </>
        ) : (
          <p className="empty">Select a request to send it.</p>
        )}
      </main>
    </div>
  )
}

function ResponsePane({
  result,
  sending,
}: {
  result: RunResult | string | undefined
  sending: boolean
}) {
  const [tab, setTab] = useState<"Body" | "Headers">("Body")
  if (sending) return <p className="empty">Sending…</p>
  if (!result) return <p className="empty">Press Send to see the response.</p>
  if (typeof result === "string")
    return (
      <p className="error" role="alert">
        {result}
      </p>
    )
  const { response } = result
  // An HTTP error status already shows in the status line.
  const failures = result.failureCategories.filter((name) => name !== "http")
  const size = response?.size ?? response?.transfer?.decodedBytes
  return (
    <section className="response" aria-label="Response">
      {(result.error || failures.length > 0) && (
        <p className={result.cancelled ? "hint" : "error"} role="alert">
          {result.error ?? `Failed checks: ${failures.join(", ")}`}
        </p>
      )}
      {result.warnings?.map((warning) => (
        <p className="hint" key={warning}>
          {warning}
        </p>
      ))}
      {response && (
        <>
          <div className="meta">
            <strong className={`s${Math.floor(response.status / 100)}`}>
              {response.status} {response.statusText}
            </strong>
            <span>{Math.round(response.timeMs)} ms</span>
            {size !== undefined && <span>{formatSize(size)}</span>}
            <div className="tabs">
              {(["Body", "Headers"] as const).map((name) => (
                <button
                  key={name}
                  aria-pressed={tab === name}
                  onClick={() => setTab(name)}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
          {tab === "Headers" ? (
            <div className="headers">
              <table>
                <tbody>
                  {Object.entries(response.headers).map(([name, value]) => (
                    <tr key={name}>
                      <th scope="row">{name}</th>
                      <td>{value}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : response.bodyKind === "binary" ? (
            <p className="empty">
              Binary response ({response.contentType ?? "unknown type"}). The
              pilot cannot show it.
            </p>
          ) : response.body ? (
            <ResponseBody body={response.body} />
          ) : (
            <p className="empty">The response has no body.</p>
          )}
        </>
      )}
    </section>
  )
}
