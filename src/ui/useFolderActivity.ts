import { useEffect, useMemo, useState } from "react"
import type { Folder } from "../schema"
import {
  folderRequests,
  loadHistories,
  type ChildRequest,
  type RequestHistory,
} from "../folderActivity"

const NO_REQUESTS: RequestHistory[] = []

/** Returns null until the history of this folder has loaded. */
export function useFolderActivity(
  collectionDir: string,
  folder: Folder | null,
  active: boolean,
  historyVersion = 0,
): RequestHistory[] | null {
  const scope = JSON.stringify([collectionDir, folder?.path])
  // A string, so folder edits that leave the requests alone do not reload.
  const requestsKey = useMemo(
    () => JSON.stringify(folder ? folderRequests(folder) : []),
    [folder],
  )
  const [loaded, setLoaded] = useState<{
    scope: string
    histories: RequestHistory[]
  } | null>(null)

  const empty = requestsKey === "[]"
  useEffect(() => {
    if (!active || empty) return
    let current = true
    const requests = JSON.parse(requestsKey) as ChildRequest[]
    void loadHistories(collectionDir, requests).then((histories) => {
      if (current) setLoaded({ scope, histories })
    })
    return () => {
      current = false
    }
  }, [active, collectionDir, empty, historyVersion, requestsKey, scope])

  if (empty) return NO_REQUESTS
  return loaded?.scope === scope ? loaded.histories : null
}
