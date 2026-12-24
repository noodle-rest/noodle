import type { ScrollBoxRenderable } from "@opentui/core"
import { useKeymap } from "@opentui/keymap/react"
import { useTerminalDimensions } from "@opentui/react"
import { useEffect, useRef } from "react"
import type { ImportPlan } from "../../app/import"
import {
  formatImportCounts,
  formatImportWarning,
  importWarningHelp,
} from "../../converters"
import { ActionButton } from "../ActionButton"
import { useTheme } from "../theme"
import { EscapeClose } from "./EscapeClose"
import { Overlay } from "./Overlay"
import { scrollByKey } from "./scrollByKey"

const FORMAT_LABELS: Record<string, string> = {
  openapi: "OpenAPI",
  swagger: "Swagger 2.0",
  postman: "Postman",
  insomnia: "Insomnia",
}

export function ImportPreview({
  plan,
  pending,
  errorText,
  onConfirm,
  onBack,
}: {
  plan: ImportPlan
  pending: boolean
  errorText: string | null
  onConfirm: () => void
  onBack: () => void
}) {
  const theme = useTheme()
  const keymap = useKeymap()
  const { width, height } = useTerminalDimensions()
  const scrollRef = useRef<ScrollBoxRenderable | null>(null)
  const { format, path, counts, warnings = [] } = plan.summary
  const error = plan.error ?? errorText
  const details = [
    ...(warnings.length ? ["Warnings", ""] : []),
    ...warnings.map(formatImportWarning),
    ...(warnings.length ? ["", ...importWarningHelp(warnings)] : []),
  ].join("\n")

  // A failed write reports above the warnings, which may be scrolled away.
  useEffect(() => {
    if (errorText) scrollRef.current?.scrollTo(0)
  }, [errorText])

  useEffect(
    () =>
      keymap.intercept(
        "key",
        ({ event }) => {
          // Import, back, and quit keep their usual handlers.
          if (event.name === "escape") return
          if (event.ctrl && (event.name === "s" || event.name === "c")) return
          scrollByKey(scrollRef.current, event.name)
          event.preventDefault()
          event.stopPropagation()
        },
        { priority: 110 },
      ),
    [keymap],
  )

  return (
    <Overlay
      visible
      width={Math.min(76, width)}
      height={error || details ? Math.min(24, height) : undefined}
      padding={1}
      gap={1}
      onClose={onBack}
    >
      <box flexDirection="row" justifyContent="space-between" flexShrink={0}>
        <text fg={theme.text}>Import Preview</text>
        <EscapeClose onClose={onBack} />
      </box>
      <box flexDirection="column" flexShrink={0}>
        <text fg={theme.textMuted}>
          Format: {FORMAT_LABELS[format] ?? format}
        </text>
        <text
          fg={theme.textMuted}
          wrapMode="char"
          maxHeight={Math.max(1, height - 14)}
        >
          Destination: {path}
        </text>
        <text fg={theme.text} wrapMode="word">
          {formatImportCounts(counts)}
        </text>
      </box>
      {error || details ? (
        <scrollbox
          id="import-preview-details"
          ref={scrollRef}
          focused
          flexGrow={1}
          minHeight={1}
          verticalScrollbarOptions={{
            trackOptions: {
              backgroundColor: theme.backgroundPanel,
              foregroundColor: theme.primary,
            },
          }}
          horizontalScrollbarOptions={{ visible: false }}
        >
          {error && (
            <text fg={theme.error} marginBottom={details ? 1 : 0}>
              {error}
            </text>
          )}
          {details && <text fg={theme.text}>{details}</text>}
        </scrollbox>
      ) : null}
      <box flexDirection="row" justifyContent="space-between" flexShrink={0}>
        <text fg={theme.textMuted} wrapMode="none">
          {(error || details) && width >= 60 ? "↑↓ scroll · PgUp/PgDn" : ""}
        </text>
        <box flexDirection="row" gap={1}>
          <ActionButton
            shortcut="^S"
            label={pending ? "importing..." : "import"}
            disabled={pending || plan.error !== undefined}
            onAction={onConfirm}
          />
          <ActionButton
            shortcut="esc"
            label="back"
            disabled={pending}
            onAction={onBack}
          />
        </box>
      </box>
    </Overlay>
  )
}
