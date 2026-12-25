import { useEffect, useMemo, useState } from "react"
import type { TimelineEntry, Method, Folder } from "../schema"
import { responseExecutionSucceeded } from "../executionResults"
import { loadTimeline } from "../filestore"
import { flattenRequests } from "./tree"

export interface RequestActivityStats {
  id: string
  name: string
  method: Method
  successRate: number | null
  avgTimeMs: number | null
  callCount: number
  lastSent: number | null
  unreadable?: true
}

export interface FolderActivityStats {
  requests: RequestActivityStats[]
}

interface ChildRequest {
  id: string
  name: string
  method: Method
}

export function computeFolderActivity(
  childRequests: ChildRequest[],
  // null marks a history file that could not be read.
  timelines: Map<string, TimelineEntry[] | null>,
): FolderActivityStats {
  const requests: RequestActivityStats[] = childRequests.map((req) => {
    const timeline = timelines.get(req.id)
    const entries = timeline ?? []
    const completed = entries.filter((entry) => !entry.cancelled)
    const timedEntries = completed.filter(
      (e) => e.response && e.response.status >= 200 && e.response.status < 400,
    )
    const successful = completed.filter(
      (entry) =>
        entry.ok ??
        (!entry.error &&
          entry.response &&
          entry.response.status >= 200 &&
          responseExecutionSucceeded(entry.response.status, entry)),
    )
    const callCount = entries.length
    const successRate =
      completed.length > 0 ? successful.length / completed.length : null
    const avgTimeMs =
      timedEntries.length > 0
        ? Math.round(
            timedEntries.reduce((s, e) => s + (e.response?.timeMs ?? 0), 0) /
              timedEntries.length,
          )
        : null
    const lastSent = entries.length > 0 ? entries[0]!.timestamp : null

    return {
      id: req.id,
      name: req.name,
      method: req.method,
      successRate,
      avgTimeMs,
      callCount,
      lastSent,
      ...(timeline === null && { unreadable: true as const }),
    }
  })

  return { requests }
}

const NO_REQUESTS: FolderActivityStats = { requests: [] }

/** Nested requests, named by their path relative to the folder. */
function folderRequests(folder: Folder): ChildRequest[] {
  return flattenRequests(folder.children).map(({ id, name, method }) => {
    const relativeId = id.slice(folder.path.length + 1)
    const directory = relativeId.slice(0, relativeId.lastIndexOf("/") + 1)
    return { id, name: directory + name, method }
  })
}

/** Returns null until the stats of this folder have loaded. */
export function useFolderActivity(
  collectionDir: string,
  folder: Folder | null,
  active: boolean,
  historyVersion = 0,
): FolderActivityStats | null {
  const scope = JSON.stringify([collectionDir, folder?.path])
  // A string, so folder edits that leave the requests alone do not reload.
  const requestsKey = useMemo(
    () => JSON.stringify(folder ? folderRequests(folder) : []),
    [folder],
  )
  const [loaded, setLoaded] = useState<{
    scope: string
    stats: FolderActivityStats
  } | null>(null)

  const empty = requestsKey === "[]"
  useEffect(() => {
    if (!active || empty) return
    let current = true
    const requests = JSON.parse(requestsKey) as ChildRequest[]
    void Promise.all(
      requests.map(async (request) => {
        const stats = (timeline: TimelineEntry[] | null) =>
          computeFolderActivity([request], new Map([[request.id, timeline]]))
            .requests[0]!
        try {
          return stats(await loadTimeline(collectionDir, request.id))
        } catch {
          return stats(null)
        }
      }),
    ).then((requests) => {
      if (current) setLoaded({ scope, stats: { requests } })
    })
    return () => {
      current = false
    }
  }, [active, collectionDir, empty, historyVersion, requestsKey, scope])

  if (empty) return NO_REQUESTS
  return loaded?.scope === scope ? loaded.stats : null
}
