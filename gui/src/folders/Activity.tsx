import { Download } from "lucide-react"
import { useEffect, useState } from "react"
import { call, type TreeItem } from "../backend/noodle"
import { shortMethod } from "../components/Palette"
import { allRequests } from "../requests/tree"
import { HeaderTable } from "../response/HeaderTable"
import { Ago } from "../response/Timeline"
import { elapsed } from "../response/units"

type Result = Awaited<ReturnType<typeof call<"folderActivity">>>
type RequestActivity = Result["requests"][number]

/** What noodle needs to know of the requests in a folder. */
export const activityParams = (
  dir: string,
  path: string,
  environment: string | undefined,
  tree: TreeItem[],
) => ({
  dir,
  path,
  environment,
  requests: allRequests(tree)
    .filter(({ id }) => id.startsWith(`${path}/`))
    .map(({ id, name, method }) => ({ id, name, method })),
})

/** What it says in place of times. */
function missing({ state, completed, lastSent }: RequestActivity) {
  if (state === "unreadable") return "Its history cannot be read"
  if (lastSent === null) return "No saved sends"
  return completed ? "No successful sends" : "Cancelled"
}

export interface ActivityProps {
  dir: string
  environment?: string
  tree: TreeItem[]
  /** A request inside is on its way, so its result comes. */
  busy: boolean
  /** Opens a request, or one of its sends in the Timeline. */
  onOpen: (id: string, entry?: string) => void
  /** Tells whether there is something to export. */
  onResults: (some: boolean) => void
  onExport: () => void
  /** The label of the export, with its key. */
  exportLabel: string
}

/** The results of the requests in a folder, in the active environment. */
export function Activity({
  dir,
  path,
  environment,
  tree,
  busy,
  onOpen,
  onResults,
  onExport,
  exportLabel,
}: ActivityProps & { path: string }) {
  const [activity, setActivity] = useState<Result>()
  const [error, setError] = useState("")
  // A new tree comes with the focus of the window: another app may have sent requests.
  useEffect(() => {
    let current = true
    call("folderActivity", activityParams(dir, path, environment, tree)).then(
      (result) => {
        if (!current) return
        setActivity(result)
        setError("")
      },
      (error: Error) => current && setError(error.message),
    )
    return () => {
      current = false
    }
  }, [dir, path, environment, tree, busy])
  const hasResults = !error && !!activity?.requests.length && !activity.empty
  useEffect(() => {
    onResults(hasResults)
    return () => onResults(false)
  }, [hasResults])

  if (error)
    return (
      <p className="error" role="alert">
        {error}
      </p>
    )
  if (!activity) return <p className="empty">Loading activity…</p>
  const { requests, failures, summary, note } = activity
  if (!requests.length)
    return <p className="empty">No requests in this folder.</p>
  if (activity.empty)
    return (
      <p className="empty">
        No activity yet. Send a request to see its results.
      </p>
    )
  const never = requests.filter(({ state }) => state === "never-sent")
  const sent = requests.filter(({ state }) => state !== "never-sent")
  const slowest = Math.max(...sent.map(({ slowestMs }) => slowestMs ?? 0))
  return (
    <>
      <div className="scroll network activity" tabIndex={-1} data-wraps>
        <HeaderTable
          title="Summary"
          titleHidden
          headers={[
            { key: "Sent", value: summary.sent },
            {
              key: "Success",
              value: summary.success
                ? `${summary.success} ${summary.results}`
                : "No completed sends",
            },
          ]}
        />
        {note && <p className="note">{note}</p>}
        {sent.length > 0 && (
          <section className="timing" aria-label="Timing">
            <h3>
              Timing<small>{sent.length}</small>
            </h3>
            <div className="entries">
              {sent.map((request) => (
                <button
                  key={request.id}
                  title={request.name}
                  onClick={() => onOpen(request.id)}
                >
                  <Name method={request.method} name={request.name} />
                  <Times request={request} longest={slowest} />
                  {request.lastSent !== null && (
                    <Ago timestamp={request.lastSent} />
                  )}
                </button>
              ))}
            </div>
            {slowest > 0 && (
              <ul>
                <li data-step="Typical">Typical</li>
                <li data-step="Slowest">
                  Slowest <span className="mono">{elapsed(slowest)}</span>
                </li>
              </ul>
            )}
          </section>
        )}
        {failures.length > 0 && (
          <section aria-label="Recent failures">
            <h3>
              Recent failures<small>{failures.length}</small>
            </h3>
            <div className="entries failures">
              {failures.map((failure) => (
                <button
                  key={`${failure.requestId} ${failure.key}`}
                  title={failure.reason}
                  // Only a manual send has an entry in the Timeline.
                  onClick={() =>
                    onOpen(
                      failure.requestId,
                      failure.source === "manual" ? failure.key : undefined,
                    )
                  }
                >
                  <Ago timestamp={failure.timestamp} />
                  <span className="source">{failure.source}</span>
                  <Name method={failure.method} name={failure.name} />
                  <code className="reason">{failure.reason}</code>
                </button>
              ))}
            </div>
          </section>
        )}
        {never.length > 0 && (
          <section aria-label="Never sent">
            <h3>
              Never sent<small>{never.length}</small>
            </h3>
            <div className="entries">
              {never.map((request) => (
                <button
                  key={request.id}
                  title={request.name}
                  onClick={() => onOpen(request.id)}
                >
                  <Name method={request.method} name={request.name} />
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
      <div className="toolbar">
        <button
          type="button"
          className="icon-button"
          aria-label="Export as CSV"
          title={exportLabel}
          onClick={onExport}
        >
          <Download size={14} />
        </button>
      </div>
    </>
  )
}

function Name({ method, name }: Pick<RequestActivity, "method" | "name">) {
  return (
    <>
      <span className={`method ${method}`}>{shortMethod(method)}</span>
      <span className="name">{name}</span>
    </>
  )
}

/** The bar ends at the slowest time, in the scale of all requests. */
function Times({
  request,
  longest,
}: {
  request: RequestActivity
  longest: number
}) {
  const { typicalMs, slowestMs } = request
  if (typicalMs === null || slowestMs === null)
    return (
      <span className={`missing ${request.state}`}>{missing(request)}</span>
    )
  const width = (ms: number) => `${(ms / (longest || 1)) * 100}%`
  return (
    <>
      <span className="bar" title={`Slowest ${elapsed(slowestMs)}`}>
        <i data-step="Typical" style={{ width: width(typicalMs) }} />
        {slowestMs > typicalMs && (
          <i
            data-step="Slowest"
            style={{ width: width(slowestMs - typicalMs) }}
          />
        )}
      </span>
      <code>{elapsed(typicalMs)}</code>
    </>
  )
}
