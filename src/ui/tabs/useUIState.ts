import { useCallback, useEffect, useRef, useState } from "react"
import type { FieldKind } from "../editMode"
import {
  loadFolderTabs,
  loadUIState,
  saveFolderTabs,
  saveUIState,
  type TabPrefs,
  type ResponseTabKind,
} from "./uiState"

type Pane = "request" | "response"

export interface UseUIStateResult {
  getTab: (requestId: string) => TabPrefs | undefined
  setTab: (
    requestId: string,
    pane: Pane,
    value: FieldKind | ResponseTabKind,
  ) => void
  getFolderTab: (path: string) => FieldKind | undefined
  setFolderTab: (path: string, tab: FieldKind) => void
}

const DEFAULTS: TabPrefs = { requestTab: "headers", responseTab: "body" }

export function useUIState(
  collectionDir: string,
  requestIds: string[],
  skip = false,
  /** Empty until the collection has loaded. */
  folderPaths: readonly string[] = [],
): UseUIStateResult {
  const [state, setState] = useState<Map<string, TabPrefs>>(new Map())
  const mapRef = useRef(state)
  mapRef.current = state

  const requestIdsRef = useRef(requestIds)
  requestIdsRef.current = requestIds

  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (skip) return
    loadUIState(collectionDir).then((m) => {
      setState(m)
    })
  }, [collectionDir, skip])

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
    }
  }, [collectionDir])

  const getTab = useCallback(
    (requestId: string): TabPrefs | undefined => {
      return state.get(requestId)
    },
    [state],
  )

  const setTab = useCallback(
    (requestId: string, pane: Pane, value: FieldKind | ResponseTabKind) => {
      if (skip) return
      const next = new Map(mapRef.current)
      const prefs = next.get(requestId) ?? { ...DEFAULTS }
      if (pane === "request") {
        prefs.requestTab = value as FieldKind
      } else {
        prefs.responseTab = value as ResponseTabKind
      }
      next.set(requestId, prefs)

      setState(next)

      if (debounceRef.current) clearTimeout(debounceRef.current)
      debounceRef.current = setTimeout(() => {
        saveUIState(collectionDir, next, new Set(requestIdsRef.current)).catch(
          (e: unknown) => {
            console.error("Failed to save UI state:", e)
          },
        )
      }, 300)
    },
    [collectionDir, skip],
  )

  const [folderTabs, setFolderTabs] = useState<Map<string, FieldKind>>(
    new Map(),
  )
  const folderTabsRef = useRef(folderTabs)
  const folderPathsRef = useRef(folderPaths)
  folderPathsRef.current = folderPaths
  const folderDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // A new folder must not reopen on the tab of a deleted one with its name.
  const publishFolderTabs = useCallback((tabs: Map<string, FieldKind>) => {
    const paths = folderPathsRef.current
    folderTabsRef.current = new Map(
      [...tabs].filter(([path]) => !paths.length || paths.includes(path)),
    )
    setFolderTabs(folderTabsRef.current)
  }, [])

  useEffect(() => {
    publishFolderTabs(new Map())
    if (skip) return
    let active = true
    loadFolderTabs(collectionDir).then((loaded) => {
      // A tab opened during the load is newer than the file.
      if (active)
        publishFolderTabs(new Map([...loaded, ...folderTabsRef.current]))
    })
    return () => {
      active = false
      if (folderDebounceRef.current) clearTimeout(folderDebounceRef.current)
    }
  }, [collectionDir, publishFolderTabs, skip])

  useEffect(() => {
    if (folderPaths.length > 0) publishFolderTabs(folderTabsRef.current)
  }, [folderPaths, publishFolderTabs])

  const getFolderTab = useCallback(
    (path: string) => folderTabs.get(path),
    [folderTabs],
  )

  const setFolderTab = useCallback(
    (path: string, tab: FieldKind) => {
      if (folderTabsRef.current.get(path) === tab) return
      publishFolderTabs(new Map(folderTabsRef.current).set(path, tab))
      // Read-only modes remember the tab, but write no file.
      if (skip) return
      if (folderDebounceRef.current) clearTimeout(folderDebounceRef.current)
      folderDebounceRef.current = setTimeout(() => {
        saveFolderTabs(
          collectionDir,
          folderTabsRef.current,
          new Set(folderPathsRef.current),
        ).catch((e: unknown) => {
          console.error("Failed to save UI state:", e)
        })
      }, 300)
    },
    [collectionDir, publishFolderTabs, skip],
  )

  return { getTab, setTab, getFolderTab, setFolderTab }
}
