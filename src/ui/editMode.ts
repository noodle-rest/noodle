import { SCRIPT_TABS, scriptPhase, type ScriptField } from "../scriptAuthoring"
export type FieldKind =
  | ScriptField
  | "headers"
  | "params"
  | "pathParams"
  | "body"
  | "auth"
  | "assertions"
  | "captures"
  | "documentation"
  | "settings"
  | "meta"
  | "activity"
export type FolderFieldKind =
  | ScriptField
  | "documentation"
  | "activity"
  | "meta"
  | "headers"
  | "auth"
export type Mode = "inactive" | "browsing" | "editing"

export type FieldSubfield = "key" | "operator" | "value" | "persist"

export interface FieldCursor {
  field: FieldKind
  row: number
  addingRow: boolean
  subfield?: FieldSubfield
}

export interface EditState {
  mode: Mode
  cursor: FieldCursor
  editingRow: number
}

export interface SectionRowCount {
  headers: number
  params: number
  pathParams: number
  body: number
  auth: number
  preScript?: number
  postScript?: number
  tests?: number
  documentation?: number
  assertions?: number
  captures?: number
  settings: number
}

export interface FolderRowCount {
  meta: number
  headers: number
  auth: number
  preScript?: number
  postScript?: number
  tests?: number
  documentation?: number
}

// Request Settings rows before the tags, which are shown first.
export const SETTINGS_FIXED_ROW_COUNT = 5

// Rows of the General tab of a folder before the tags, which are shown
// between them, so that a change of the tags moves no other row.
export const FOLDER_LOCATION_ROW = 1
export const FOLDER_FIXED_ROW_COUNT = 2

/** What a row of the General tab is; the tag after the last one adds a tag. */
export function folderMetaRow(
  row: number,
  tags: string[] = [],
): "name" | "location" | { tag: number } {
  if (row <= 0) return "name"
  if (row === FOLDER_LOCATION_ROW) return "location"
  return { tag: Math.min(row - FOLDER_FIXED_ROW_COUNT, tags.length) }
}

function moveFolderMetaRow(row: number, delta: 1 | -1, count: number): number {
  const last = count - 1
  const position =
    row === 0 ? 0 : row === FOLDER_LOCATION_ROW ? last : Math.min(row, last) - 1
  const next = Math.max(0, Math.min(position + delta, last))
  return next === 0 ? 0 : next === last ? FOLDER_LOCATION_ROW : next + 1
}

export function isEditingDocumentation({ mode, cursor }: EditState): boolean {
  return mode === "editing" && cursor.field === "documentation"
}

/** Tabs that stay behind the + menu until they hold something or were opened. */
export function isOptionalTab(field: string): boolean {
  return (
    field === "assertions" ||
    field === "captures" ||
    field === "documentation" ||
    !!scriptPhase(field)
  )
}

function settingsRowAt(position: number, count: number): number {
  const tagRowCount = count - SETTINGS_FIXED_ROW_COUNT
  return position < tagRowCount
    ? SETTINGS_FIXED_ROW_COUNT + position
    : position - tagRowCount
}

function settingsRowPosition(row: number, count: number): number {
  const tagRowCount = count - SETTINGS_FIXED_ROW_COUNT
  return row >= SETTINGS_FIXED_ROW_COUNT
    ? row - SETTINGS_FIXED_ROW_COUNT
    : tagRowCount + row
}

export const FIELD_ORDER: FieldKind[] = [
  "headers",
  "params",
  "pathParams",
  "body",
  "auth",
  "assertions",
  "captures",
  ...SCRIPT_TABS.map((tab) => tab.id),
  "documentation",
  "settings",
]

export const FOLDER_FIELD_ORDER: FolderFieldKind[] = [
  "meta",
  "headers",
  "auth",
  ...SCRIPT_TABS.map((tab) => tab.id),
  "documentation",
  "activity",
]

export function initialEditState(): EditState {
  return {
    mode: "inactive",
    cursor: { field: "headers", row: -1, addingRow: false },
    editingRow: -1,
  }
}

export function initialFolderEditState(): EditState {
  return {
    mode: "inactive",
    cursor: { field: "meta", row: -1, addingRow: false },
    editingRow: -1,
  }
}

export function enterEditBrowse(
  prev: EditState,
  counts: SectionRowCount = {
    headers: 0,
    params: 0,
    pathParams: 0,
    body: 0,
    auth: 0,
    assertions: 0,
    captures: 0,
    settings: 0,
  },
  startField: FieldKind = "headers",
): EditState {
  if (prev.mode !== "inactive") return prev
  return {
    mode: "browsing",
    cursor: cursorForField(startField, counts),
    editingRow: -1,
  }
}

export function enterFolderEditBrowse(
  prev: EditState,
  counts: FolderRowCount = {
    meta: 0,
    headers: 0,
    auth: 0,
  },
  startField: FolderFieldKind = "meta",
): EditState {
  if (prev.mode !== "inactive") return prev
  return {
    mode: "browsing",
    cursor: folderCursorForField(startField, counts),
    editingRow: -1,
  }
}

export function exitEditBrowse(prev: EditState): EditState {
  if (prev.mode !== "browsing") return prev
  return { ...prev, mode: "inactive" }
}

export function cycleField(
  current: FieldKind,
  delta: 1 | -1,
  counts: SectionRowCount,
  revealedOptionalTabs: readonly FieldKind[] = [],
): FieldKind {
  const fields = FIELD_ORDER.filter(
    (field) =>
      field === current ||
      !isOptionalTab(field) ||
      revealedOptionalTabs.includes(field) ||
      !!counts[field as keyof SectionRowCount],
  )
  const idx = fields.indexOf(current)
  return fields[(idx + delta + fields.length) % fields.length]!
}

export function folderFieldIndex(field: FolderFieldKind): number {
  return FOLDER_FIELD_ORDER.indexOf(field)
}

export function cycleFolderField(
  current: FieldKind,
  delta: 1 | -1,
  counts: FolderRowCount,
  revealedOptionalTabs: readonly FieldKind[] = [],
): FolderFieldKind {
  const fields = FOLDER_FIELD_ORDER.filter(
    (field) =>
      field === current ||
      !isOptionalTab(field) ||
      revealedOptionalTabs.includes(field) ||
      !!counts[field as keyof FolderRowCount],
  )
  const idx = fields.indexOf(current as FolderFieldKind)
  return fields[(idx + delta + fields.length) % fields.length]!
}

export function cursorForField(
  field: FieldKind,
  counts: SectionRowCount,
): FieldCursor {
  if (scriptPhase(field)) return { field, row: 0, addingRow: false }
  switch (field) {
    case "body":
    case "documentation":
      return { field, row: 0, addingRow: false }
    case "auth":
      return { field, row: 0, addingRow: false }
    case "settings":
      return {
        field,
        row:
          counts.settings > SETTINGS_FIXED_ROW_COUNT
            ? SETTINGS_FIXED_ROW_COUNT
            : 0,
        addingRow: false,
      }
    case "activity":
      return { field, row: 0, addingRow: false }
  }
  const count =
    field === "headers"
      ? counts.headers
      : field === "params"
        ? counts.params
        : field === "assertions"
          ? (counts.assertions ?? 0)
          : field === "captures"
            ? (counts.captures ?? 0)
            : counts.pathParams
  if (count === 0) {
    if (field === "pathParams") {
      return { field, row: -1, addingRow: false }
    }
    return { field, row: -1, addingRow: true }
  }
  return { field, row: 0, addingRow: false }
}

export function folderCursorForField(
  field: FolderFieldKind,
  counts: FolderRowCount,
): FieldCursor {
  if (scriptPhase(field)) return { field, row: 0, addingRow: false }
  switch (field) {
    case "meta":
    case "auth":
    case "documentation":
      return { field, row: 0, addingRow: false }
    case "activity":
      return { field: "activity", row: 0, addingRow: false }
    case "headers": {
      if (counts.headers === 0) {
        return { field, row: -1, addingRow: true }
      }
      return { field, row: 0, addingRow: false }
    }
  }
  return { field, row: 0, addingRow: false }
}

export function toggleSubfield(prev: EditState): EditState {
  if (prev.mode !== "editing") return prev
  const { field } = prev.cursor
  if (
    field !== "headers" &&
    field !== "params" &&
    field !== "pathParams" &&
    field !== "body" &&
    field !== "assertions" &&
    field !== "captures" &&
    field !== "meta"
  )
    return prev
  if (field === "pathParams") return prev
  if (field === "assertions") {
    const current = prev.cursor.subfield ?? "key"
    const next: FieldSubfield =
      current === "key" ? "operator" : current === "operator" ? "value" : "key"
    return { ...prev, cursor: { ...prev.cursor, subfield: next } }
  }
  if (field === "captures") {
    const current = prev.cursor.subfield ?? "key"
    const next: FieldSubfield =
      current === "key" ? "value" : current === "value" ? "persist" : "key"
    return { ...prev, cursor: { ...prev.cursor, subfield: next } }
  }
  const current = prev.cursor.subfield ?? "key"
  const next: "key" | "value" = current === "key" ? "value" : "key"
  return {
    ...prev,
    cursor: { ...prev.cursor, subfield: next },
  }
}

export function moveFieldCursor(
  prev: EditState,
  delta: 1 | -1,
  counts: SectionRowCount,
  revealedOptionalTabs: readonly FieldKind[] = [],
): EditState {
  if (prev.mode !== "browsing") return prev
  const nextField = cycleField(
    prev.cursor.field,
    delta,
    counts,
    revealedOptionalTabs,
  )
  return {
    ...prev,
    cursor: cursorForField(nextField, counts),
  }
}

export function moveFolderFieldCursor(
  prev: EditState,
  delta: 1 | -1,
  counts: FolderRowCount,
  revealedOptionalTabs: readonly FieldKind[] = [],
): EditState {
  if (prev.mode !== "browsing") return prev
  const nextField = cycleFolderField(
    prev.cursor.field,
    delta,
    counts,
    revealedOptionalTabs,
  )
  return {
    ...prev,
    cursor: folderCursorForField(nextField, counts),
  }
}

export function moveRowCursor(
  prev: EditState,
  delta: 1 | -1,
  counts: SectionRowCount,
): EditState {
  if (prev.mode !== "browsing") return prev
  const { field } = prev.cursor
  if (
    field !== "headers" &&
    field !== "params" &&
    field !== "pathParams" &&
    field !== "settings" &&
    field !== "auth" &&
    field !== "assertions" &&
    field !== "captures" &&
    field !== "body"
  )
    return prev
  let count = 0
  if (field === "headers") count = counts.headers
  else if (field === "params") count = counts.params
  else if (field === "pathParams") count = counts.pathParams
  else if (field === "settings") count = counts.settings
  else if (field === "auth") count = counts.auth
  else if (field === "assertions") count = counts.assertions ?? 0
  else if (field === "captures") count = counts.captures ?? 0
  else if (field === "body") count = counts.body

  if (count === 0) return prev

  if (prev.cursor.addingRow) {
    return {
      ...prev,
      cursor: { field, row: delta > 0 ? 0 : count - 1, addingRow: false },
    }
  }

  const row = prev.cursor.row
  const next = row + delta

  if (field === "settings" && count > SETTINGS_FIXED_ROW_COUNT) {
    const nextPosition = settingsRowPosition(row, count) + delta
    if (nextPosition < 0 || nextPosition > count - 1) return prev
    return {
      ...prev,
      cursor: {
        field,
        row: settingsRowAt(nextPosition, count),
        addingRow: false,
      },
    }
  }

  if (field === "settings" || field === "auth") {
    // settings has no addingRow state, clamp to bounds
    if (next < 0)
      return { ...prev, cursor: { field, row: 0, addingRow: false } }
    if (next > count - 1)
      return { ...prev, cursor: { field, row: count - 1, addingRow: false } }
    return { ...prev, cursor: { field, row: next, addingRow: false } }
  }

  if (field === "body") {
    // row 0 is the type Select (clamped, no addingRow wrap)
    // rows 1..count-1 are content entries (addingRow wrap)
    if (prev.cursor.addingRow) {
      if (delta > 0) {
        return { ...prev, cursor: { field, row: 1, addingRow: false } }
      }
      return { ...prev, cursor: { field, row: count - 1, addingRow: false } }
    }
    if (prev.cursor.row === 0) {
      if (delta > 0 && count > 1) {
        return { ...prev, cursor: { field, row: 1, addingRow: false } }
      }
      if (delta > 0) {
        return { ...prev, cursor: { field, row: -1, addingRow: true } }
      }
      if (delta < 0) {
        return prev
      }
      return prev
    }
    if (next < 1) {
      return { ...prev, cursor: { field, row: 0, addingRow: false } }
    }
    if (next > count - 1) {
      return { ...prev, cursor: { field, row: -1, addingRow: true } }
    }
    return { ...prev, cursor: { field, row: next, addingRow: false } }
  }

  if (field === "pathParams") {
    if (next < 0) {
      return { ...prev, cursor: { field, row: count - 1, addingRow: false } }
    }
    if (next > count - 1) {
      return { ...prev, cursor: { field, row: 0, addingRow: false } }
    }
    return { ...prev, cursor: { field, row: next, addingRow: false } }
  }

  if (next < 0) {
    return { ...prev, cursor: { field, row: -1, addingRow: true } }
  }
  if (next > count - 1) {
    return { ...prev, cursor: { field, row: -1, addingRow: true } }
  }
  return { ...prev, cursor: { field, row: next, addingRow: false } }
}

export function moveRowFirst(
  prev: EditState,
  counts: SectionRowCount,
): EditState {
  if (prev.mode !== "browsing") return prev
  const { field } = prev.cursor
  if (
    field !== "headers" &&
    field !== "params" &&
    field !== "pathParams" &&
    field !== "settings" &&
    field !== "auth" &&
    field !== "assertions" &&
    field !== "captures" &&
    field !== "body"
  )
    return prev
  let count = 0
  if (field === "headers") count = counts.headers
  else if (field === "params") count = counts.params
  else if (field === "pathParams") count = counts.pathParams
  else if (field === "settings") count = counts.settings
  else if (field === "auth") count = counts.auth
  else if (field === "assertions") count = counts.assertions ?? 0
  else if (field === "captures") count = counts.captures ?? 0
  else if (field === "body") count = counts.body

  if (count === 0) {
    if (
      field === "headers" ||
      field === "params" ||
      field === "assertions" ||
      field === "captures"
    ) {
      return { ...prev, cursor: { field, row: -1, addingRow: true } }
    }
    if (field === "pathParams") {
      return prev
    }
    return prev
  }

  if (field === "settings" && count > SETTINGS_FIXED_ROW_COUNT) {
    return {
      ...prev,
      cursor: { field, row: SETTINGS_FIXED_ROW_COUNT, addingRow: false },
    }
  }

  return { ...prev, cursor: { field, row: 0, addingRow: false } }
}

export function moveRowLast(
  prev: EditState,
  counts: SectionRowCount,
): EditState {
  if (prev.mode !== "browsing") return prev
  const { field } = prev.cursor
  if (
    field !== "headers" &&
    field !== "params" &&
    field !== "pathParams" &&
    field !== "settings" &&
    field !== "auth" &&
    field !== "assertions" &&
    field !== "captures" &&
    field !== "body"
  )
    return prev
  let count = 0
  if (field === "headers") count = counts.headers
  else if (field === "params") count = counts.params
  else if (field === "pathParams") count = counts.pathParams
  else if (field === "settings") count = counts.settings
  else if (field === "auth") count = counts.auth
  else if (field === "assertions") count = counts.assertions ?? 0
  else if (field === "captures") count = counts.captures ?? 0
  else if (field === "body") count = counts.body

  if (
    field === "headers" ||
    field === "params" ||
    field === "assertions" ||
    field === "captures"
  ) {
    return { ...prev, cursor: { field, row: -1, addingRow: true } }
  }
  if (field === "pathParams") {
    if (count === 0) return prev
    return { ...prev, cursor: { field, row: count - 1, addingRow: false } }
  }
  if (count === 0) return prev
  if (field === "settings" && count > SETTINGS_FIXED_ROW_COUNT) {
    return {
      ...prev,
      cursor: {
        field,
        row: SETTINGS_FIXED_ROW_COUNT - 1,
        addingRow: false,
      },
    }
  }
  return { ...prev, cursor: { field, row: count - 1, addingRow: false } }
}

export function moveFolderRowCursor(
  prev: EditState,
  delta: 1 | -1,
  counts: FolderRowCount,
): EditState {
  if (prev.mode !== "browsing") return prev
  const { field } = prev.cursor
  if (field !== "meta" && field !== "headers" && field !== "auth") return prev

  let count = 0
  if (field === "meta") count = counts.meta
  else if (field === "headers") count = counts.headers
  else if (field === "auth") count = counts.auth

  if (count === 0) return prev

  if (prev.cursor.addingRow) {
    return {
      ...prev,
      cursor: { field, row: delta > 0 ? 0 : count - 1, addingRow: false },
    }
  }

  const row = prev.cursor.row
  const next = row + delta

  if (field === "meta" && count > FOLDER_FIXED_ROW_COUNT)
    return {
      ...prev,
      cursor: {
        field,
        row: moveFolderMetaRow(row, delta, count),
        addingRow: false,
      },
    }

  if (field === "meta" || field === "auth") {
    if (next < 0)
      return { ...prev, cursor: { field, row: 0, addingRow: false } }
    if (next > count - 1)
      return { ...prev, cursor: { field, row: count - 1, addingRow: false } }
    return { ...prev, cursor: { field, row: next, addingRow: false } }
  }

  if (next < 0) {
    return { ...prev, cursor: { field, row: -1, addingRow: true } }
  }
  if (next > count - 1) {
    return { ...prev, cursor: { field, row: -1, addingRow: true } }
  }
  return { ...prev, cursor: { field, row: next, addingRow: false } }
}

export function beginEditing(prev: EditState): EditState {
  if (prev.mode !== "browsing") return prev
  if (prev.cursor.field === "activity") return prev
  if (prev.cursor.field === "settings" && prev.cursor.row === 1) return prev
  if (prev.cursor.field === "pathParams" && prev.cursor.row < 0) return prev
  const subfield: FieldSubfield | undefined =
    prev.cursor.field === "pathParams"
      ? "value"
      : prev.cursor.field === "headers" ||
          prev.cursor.field === "params" ||
          prev.cursor.field === "meta"
        ? "key"
        : prev.cursor.field === "body"
          ? "key"
          : prev.cursor.field === "assertions" ||
              prev.cursor.field === "captures"
            ? "key"
            : undefined
  return {
    ...prev,
    mode: "editing",
    editingRow: prev.cursor.addingRow ? -1 : prev.cursor.row,
    cursor: { ...prev.cursor, subfield },
  }
}

export function commitEditing(prev: EditState): EditState {
  if (prev.mode !== "editing") return prev
  return {
    ...prev,
    mode: "browsing",
    editingRow: -1,
    cursor: { ...prev.cursor, subfield: undefined },
  }
}

export function cancelEditing(prev: EditState): EditState {
  if (prev.mode !== "editing") return prev
  return {
    ...prev,
    mode: "browsing",
    editingRow: -1,
    cursor: { ...prev.cursor, subfield: undefined },
  }
}
