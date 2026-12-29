import type { Environment } from "../schema"
import { MouseButton } from "@opentui/core"
import { useState } from "react"
import {
  FOLDER_FIXED_ROW_COUNT,
  FOLDER_LOCATION_ROW,
  folderMetaRow,
  type EditState,
} from "./editMode"
import type { Theme } from "./theme"
import { LeftBar } from "./borders"
import { TagsRow } from "./TagsRow"
import { VarInput } from "./VarInput"

export interface FolderMetaTabProps {
  name: string
  tags?: string[]
  /** The directory inside the collection, which a new name does not change. */
  path: string
  editState: EditState
  editValue: string
  setEditValue: (v: string) => void
  browseActive: boolean
  theme: Theme
  activeEnv?: Environment | null
  onActivate?: (row: number) => void
}

export function FolderMetaTab({
  name,
  tags,
  path,
  editState,
  setEditValue,
  browseActive,
  theme,
  activeEnv,
  onActivate,
}: FolderMetaTabProps) {
  const [hovered, setHovered] = useState<"name" | "location" | null>(null)
  const inEdit = editState.mode === "editing"
  const cursorHere = editState.cursor.field === "meta"
  const editingRow = inEdit && cursorHere ? editState.cursor.row : -1

  const current =
    browseActive && cursorHere
      ? folderMetaRow(editState.cursor.row, tags)
      : undefined
  const nameActive = current === "name"
  const locationActive = current === "location"
  const selectedTag = typeof current === "object" ? current.tag : undefined
  const nameEditing = editingRow === 0

  return (
    <box style={{ flexDirection: "column", gap: 1, padding: 1 }}>
      <text fg={theme.textMuted}>Edit folder metadata.</text>
      <box
        id="folder-meta-field"
        border={[...LeftBar.border]}
        customBorderChars={LeftBar.customBorderChars}
        borderColor={
          nameActive || nameEditing ? theme.primary : theme.borderSubtle
        }
        style={{
          flexDirection: nameEditing ? "row" : undefined,
          gap: nameEditing ? 1 : undefined,
          backgroundColor:
            nameActive || (hovered === "name" && !nameEditing && onActivate)
              ? theme.backgroundElement
              : undefined,
          paddingLeft: 1,
        }}
        onMouseDown={
          !nameEditing && onActivate
            ? (event) => {
                if (event.button !== MouseButton.LEFT) return
                onActivate(0)
                event.stopPropagation()
              }
            : undefined
        }
        onMouseOver={
          !nameEditing && onActivate ? () => setHovered("name") : undefined
        }
        onMouseOut={
          !nameEditing && onActivate ? () => setHovered(null) : undefined
        }
      >
        {nameEditing ? (
          <>
            <text fg={theme.textMuted}>Name: </text>
            <VarInput
              value={name}
              env={activeEnv ?? null}
              isEditing
              useTextarea
              onChange={setEditValue}
            />
          </>
        ) : (
          <VarInput
            value={`Name: ${name}`}
            env={activeEnv ?? null}
            isEditing={false}
            baseColor={theme.text}
          />
        )}
      </box>
      <box style={{ flexDirection: "column" }}>
        <TagsRow
          id="folder-meta-tags"
          rowId={(index) => `folder-meta-${FOLDER_FIXED_ROW_COUNT + index}`}
          tags={tags}
          active={selectedTag !== undefined}
          paddingLeft={1}
          selected={selectedTag}
          onActivate={
            onActivate
              ? (index) => onActivate(FOLDER_FIXED_ROW_COUNT + index)
              : undefined
          }
        />
        <text fg={theme.textMuted}>Also apply to every request inside</text>
      </box>
      <box
        id={`folder-meta-${FOLDER_LOCATION_ROW}`}
        style={{ flexDirection: "column" }}
      >
        <box
          border={[...LeftBar.border]}
          customBorderChars={LeftBar.customBorderChars}
          borderColor={locationActive ? theme.primary : theme.borderSubtle}
          style={{
            backgroundColor:
              locationActive || (hovered === "location" && onActivate)
                ? theme.backgroundElement
                : undefined,
            paddingLeft: 1,
          }}
          onMouseDown={
            onActivate
              ? (event) => {
                  if (event.button !== MouseButton.LEFT) return
                  onActivate(FOLDER_LOCATION_ROW)
                  event.stopPropagation()
                }
              : undefined
          }
          onMouseOver={onActivate ? () => setHovered("location") : undefined}
          onMouseOut={onActivate ? () => setHovered(null) : undefined}
        >
          <text fg={theme.text}>Location: {path}</text>
        </box>
        <text fg={theme.textMuted}>
          The folder on disk
          {onActivate ? ". Enter opens it in the external editor" : ""}
        </text>
      </box>
    </box>
  )
}
