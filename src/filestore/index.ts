import type { Collection, CollectionSettings, Request } from "../schema"
import {
  loadCollection,
  loadCollectionBrowse,
  loadCollectionFiles,
  loadSettings,
  parseCollectionSettings,
  parseSettingsText,
  type LoadOptions,
} from "./load"
import {
  saveRequest,
  saveSettings,
  deleteRequest,
  saveFolder,
  deleteFolder,
} from "./save"
import { ensureCollectionBootstrapped } from "./bootstrap"
import {
  loadLastStatus,
  loadTimeline,
  loadTimelineBody,
  loadRuns,
  saveRuns,
  exportTimelineEntry,
  timelineEntryText,
  getDownloadsDir,
  saveTimelineEntry,
  moveTimeline,
  renameTimelineEnvironment,
  flushTimelines,
  pruneTimeline,
  DEFAULT_TIMELINE_MAX_ENTRIES,
  clearTimelineForRequest,
  clearAllTimeline,
} from "./timeline"

export {
  loadCollectionFiles,
  loadSettings,
  parseCollectionSettings,
  parseSettingsText,
  loadCollectionBrowse,
  saveSettings,
  saveRequest,
  deleteRequest,
  saveFolder,
  deleteFolder,
  ensureCollectionBootstrapped,
  loadLastStatus,
  loadTimeline,
  loadTimelineBody,
  loadRuns,
  saveRuns,
  exportTimelineEntry,
  timelineEntryText,
  getDownloadsDir,
  saveTimelineEntry,
  moveTimeline,
  renameTimelineEnvironment,
  flushTimelines,
  pruneTimeline,
  DEFAULT_TIMELINE_MAX_ENTRIES,
  clearTimelineForRequest,
  clearAllTimeline,
}
export type { ActivityRun } from "./timeline"
export type { CollectionSettings }

export interface Filestore {
  loadCollection(dir: string, options?: LoadOptions): Promise<Collection>
  saveRequest(dir: string, req: Request): Promise<void>
}

export const filestore: Filestore = {
  loadCollection,
  saveRequest,
}
