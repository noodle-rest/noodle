import { useCallback } from "react"
import type { CliRenderer } from "@opentui/core"
import type { TimelineBodyRef, TimelineEntry } from "../schema"
import { exportTimelineEntry, loadTimelineBody } from "../filestore"
import { collapseUserPath } from "../userPath"
import { copyToClipboard } from "./clipboard"
import { showToast } from "./Toast"

export function useTimelineActions(
  collectionDir: string,
  renderer: CliRenderer,
) {
  const onLoadTimelineBody = useCallback(
    (entry: TimelineEntry, ref: TimelineBodyRef) =>
      loadTimelineBody(collectionDir, entry.request.id, ref),
    [collectionDir],
  )
  const onCopyTimelineHeaders = useCallback(
    (headersText: string) => {
      if (copyToClipboard(headersText, renderer))
        showToast("Timeline headers copied", "success")
      else showToast("Failed to copy timeline headers", "error")
    },
    [renderer],
  )
  const onCopyTimelineBody = useCallback(
    (body: string) => {
      if (copyToClipboard(body, renderer))
        showToast("Timeline body copied", "success")
      else showToast("Failed to copy timeline body", "error")
    },
    [renderer],
  )
  const onExportTimelineEntry = useCallback(
    (entry: TimelineEntry) => {
      exportTimelineEntry(collectionDir, entry).then(
        (path) =>
          showToast(
            `Timeline entry exported to ${collapseUserPath(path)}`,
            "success",
          ),
        () => showToast("Failed to export timeline entry", "error"),
      )
    },
    [collectionDir],
  )

  return {
    onLoadTimelineBody,
    onCopyTimelineHeaders,
    onCopyTimelineBody,
    onExportTimelineEntry,
  }
}
