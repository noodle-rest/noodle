import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react"
import { MouseButton } from "@opentui/core"
import { ActionButton } from "../ActionButton"
import { Select, type SelectItem } from "../Select"
import { isImportUrl } from "../../importSource"
import type { ImportPlan } from "../../app/import"
import { useTheme } from "../theme"
import { VarInput, type VarInputHandle } from "../VarInput"
import type {
  CollectionImportDestination,
  CollectionImportValues,
} from "../collectionImport"
import { EscapeClose } from "./EscapeClose"
import { ImportPreview } from "./ImportPreview"
import { Overlay } from "./Overlay"

type ImportFocus = "source" | "destination" | "parent"

export interface ImportCollectionOverlayHandle {
  cycleFocus: (direction: 1 | -1) => void
  commitField: () => void
  confirm: () => CollectionImportValues | null
  getFocus: () => ImportFocus
  setError: (message: string | null) => void
}

// A download can still be cancelled; an import that may be writing cannot.
export type ImportPending = boolean | "downloading"

interface ImportCollectionOverlayProps {
  visible: boolean
  initialParentDir: string
  pending?: ImportPending
  // Replaces the form, which keeps its values for going back.
  preview?: ImportPlan | null
  onConfirm?: () => void
  onClose?: () => void
}

const DESTINATIONS: SelectItem[] = [
  { id: "new", label: "New collection" },
  { id: "current", label: "Current collection" },
]

export const ImportCollectionOverlay = forwardRef<
  ImportCollectionOverlayHandle,
  ImportCollectionOverlayProps
>(function ImportCollectionOverlay(
  {
    visible,
    initialParentDir,
    pending = false,
    preview = null,
    onConfirm,
    onClose,
  },
  ref,
) {
  const theme = useTheme()
  const [source, setSource] = useState("@/")
  const [destination, setDestination] =
    useState<CollectionImportDestination>("new")
  const [parentDir, setParentDir] = useState(initialParentDir)
  const [focus, setFocus] = useState<ImportFocus>("source")
  const [destinationOpen, setDestinationOpen] = useState(false)
  const [errorText, setErrorText] = useState<string | null>(null)
  // Pasting a URL after the initial "@/" leaves all or part of it in front.
  const sourceValue = source.trim().replace(/^@\/?(?=https?:\/\/)/i, "")
  const closable = !pending || pending === "downloading"
  const sourceRef = useRef<VarInputHandle | null>(null)
  const parentRef = useRef<VarInputHandle | null>(null)

  const focusOrder: ImportFocus[] =
    destination === "new"
      ? ["source", "destination", "parent"]
      : ["source", "destination"]

  const cycleFocus = (direction: 1 | -1) => {
    if (pending || preview) return
    setErrorText(null)
    setFocus((current) => {
      const index = Math.max(0, focusOrder.indexOf(current))
      return focusOrder[
        (index + direction + focusOrder.length) % focusOrder.length
      ]!
    })
  }

  useImperativeHandle(ref, () => ({
    cycleFocus,
    commitField: () => cycleFocus(1),
    confirm: () => {
      if (preview?.error) return null
      const trimmedParent = parentDir.trim()
      if (!sourceValue) {
        setErrorText("Source file or URL is required")
        return null
      }
      if (destination === "new" && !trimmedParent) {
        setErrorText("Parent folder is required")
        return null
      }
      setErrorText(null)
      return {
        source: sourceValue,
        destination,
        parentDir: trimmedParent,
      }
    },
    getFocus: () => focus,
    setError: setErrorText,
  }))

  useEffect(() => {
    if (!visible) return
    setSource("@/")
    setDestination("new")
    setParentDir(initialParentDir)
    setFocus("source")
    setErrorText(null)
  }, [initialParentDir, visible])

  useEffect(() => {
    if (focus === "source") sourceRef.current?.focus()
    if (focus === "parent") parentRef.current?.focus()
  }, [focus])

  // The form stays mounted under the preview to keep its input state.
  const locked = Boolean(pending || preview)

  return (
    <>
      {visible && preview && (
        <ImportPreview
          plan={preview}
          pending={Boolean(pending)}
          errorText={errorText}
          onConfirm={() => onConfirm?.()}
          onBack={() => closable && onClose?.()}
        />
      )}
      <Overlay
        visible={visible}
        hidden={Boolean(preview)}
        width={72}
        padding={1}
        gap={1}
        onClose={() => closable && onClose?.()}
      >
        <box
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            paddingBottom: 1,
            paddingX: 2,
          }}
        >
          <text fg={theme.text}>Import Collection</text>
          <EscapeClose onClose={() => closable && onClose?.()} />
        </box>

        <box
          style={{
            paddingX: 2,
            flexDirection: "column",
            gap: 1,
            paddingBottom: 1,
          }}
        >
          <box style={{ flexDirection: "column" }}>
            <text fg={theme.textMuted}>Source File or URL</text>
            <box
              onMouseDown={(event) => {
                if (event.button === MouseButton.LEFT) setFocus("source")
              }}
            >
              <VarInput
                ref={sourceRef}
                value={source}
                env={null}
                isEditing={!locked}
                isFocused={focus === "source" && !preview}
                onChange={(value) => {
                  setSource(value)
                  setErrorText(null)
                }}
                pathCompletion={
                  isImportUrl(sourceValue) ? undefined : { kind: "file" }
                }
                placeholder="@/api.yml"
                backgroundColor={theme.backgroundElement}
                focusedBackgroundColor={theme.borderSubtle}
                paddingX={1}
                style={{ flexGrow: 1, flexShrink: 1 }}
              />
            </box>
          </box>

          <box
            style={{
              flexDirection: "column",
              zIndex: destinationOpen ? 1 : undefined,
            }}
          >
            <text fg={theme.textMuted}>Destination</text>
            <Select
              items={DESTINATIONS}
              value={destination}
              onChange={(value) => {
                if (pending) return
                setDestination(value as CollectionImportDestination)
                setErrorText(null)
              }}
              focused={focus === "destination" && !locked}
              onOpenChange={setDestinationOpen}
              onActivate={() => setFocus("destination")}
              triggerPriority={110}
            />
          </box>

          {destination === "new" && (
            <box style={{ flexDirection: "column" }}>
              <text fg={theme.textMuted}>Parent Folder</text>
              <box
                onMouseDown={(event) => {
                  if (event.button === MouseButton.LEFT) setFocus("parent")
                }}
              >
                <VarInput
                  ref={parentRef}
                  value={parentDir}
                  env={null}
                  isEditing={!locked}
                  isFocused={focus === "parent" && !preview}
                  onChange={(value) => {
                    setParentDir(value)
                    setErrorText(null)
                  }}
                  pathCompletion={{ kind: "directory" }}
                  placeholder="@/Collections"
                  backgroundColor={theme.backgroundElement}
                  focusedBackgroundColor={theme.borderSubtle}
                  paddingX={1}
                  style={{ flexGrow: 1, flexShrink: 1 }}
                />
              </box>
              <text fg={theme.textMuted} wrapMode="word">
                The source collection name determines the new folder name.
              </text>
            </box>
          )}

          <text fg={theme.textMuted} wrapMode="word">
            Auto-detects OpenAPI 3, Swagger 2, Postman, and Insomnia files.
          </text>
          {errorText && (
            <text fg={theme.error} wrapMode="word">
              {errorText}
            </text>
          )}
        </box>

        <box
          style={{
            flexDirection: "row",
            justifyContent: "flex-end",
            gap: 1,
            paddingX: 2,
          }}
        >
          <ActionButton
            shortcut="^S"
            label={
              pending === "downloading"
                ? "downloading..."
                : pending
                  ? "reading..."
                  : "preview"
            }
            disabled={Boolean(pending)}
            onAction={() => onConfirm?.()}
          />
          <ActionButton
            shortcut="esc"
            label={pending === "downloading" ? "cancel" : "close"}
            disabled={!closable}
            onAction={() => onClose?.()}
          />
        </box>
      </Overlay>
    </>
  )
})
