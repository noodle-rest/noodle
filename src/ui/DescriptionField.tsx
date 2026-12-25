import type { ScrollBoxRenderable, TextareaRenderable } from "@opentui/core"
import { useKeymap } from "@opentui/keymap/react"
import { useContext, useEffect, useRef, useState } from "react"
import { ScriptAuthoringContext } from "./editor/ScriptEditor"
import { SettingsField } from "./settings/SettingsField"
import { useTheme } from "./theme"

// Fits the request pane of an 80x24 terminal, so the caret stays visible.
const HEIGHT = 4

/** Plain Markdown source: variables are neither highlighted nor completed. */
export function DescriptionField({
  id,
  value = "",
  hint,
  flush,
  active,
  editing,
  onChange,
  onActivate,
}: {
  id: string
  value?: string
  hint?: string
  flush?: boolean
  active: boolean
  editing: boolean
  onChange: (value: string) => void
  onActivate?: () => void
}) {
  const theme = useTheme()
  const overlayActive = useContext(ScriptAuthoringContext)?.overlayActive
  const [textarea, setTextarea] = useState<TextareaRenderable | null>(null)
  const scrollRef = useRef<ScrollBoxRenderable | null>(null)
  const keymap = useKeymap()
  useEffect(() => {
    if (!active) return
    // The pane listens for these keys too, so take them first.
    return keymap.intercept(
      "key",
      ({ event }) => {
        const box = scrollRef.current
        if (!box || keymap.getData("app.overlay") !== "none") return
        if (event.name !== "pagedown" && event.name !== "pageup") return
        const before = box.scrollTop
        box.scrollBy(event.name === "pagedown" ? 1 : -1, "viewport")
        // At either end the pane scrolls instead.
        if (box.scrollTop === before) return
        event.preventDefault()
        event.stopPropagation()
      },
      { priority: 120 },
    )
  }, [active, keymap])

  const areaColor = editing ? theme.borderSubtle : theme.backgroundElement
  // Neutral: only the thumb shows, on the color of the text area.
  const trackOptions = {
    backgroundColor: areaColor,
    foregroundColor: theme.textMuted,
  }

  return (
    <SettingsField
      id={id}
      title="Description"
      description={hint}
      active={active || editing}
      fill={false}
      stacked
      flush={flush}
      onMouseDown={editing ? undefined : onActivate}
    >
      <box
        style={{
          flexGrow: 1,
          minWidth: 0,
          height: HEIGHT,
          flexDirection: "row",
          paddingLeft: 1,
          backgroundColor: areaColor,
        }}
      >
        {editing ? (
          <>
            <textarea
              id={`${id}-input`}
              ref={setTextarea}
              initialValue={value}
              placeholder="Markdown"
              onContentChange={() => textarea && onChange(textarea.plainText)}
              focused={!overlayActive}
              style={{
                height: HEIGHT,
                flexGrow: 1,
                flexBasis: 0,
                marginRight: 1,
              }}
              keyBindings={[{ name: "return", shift: true, action: "newline" }]}
              // Clicks elsewhere reach the pane, which commits the edit.
              onMouseDown={(event) => event.stopPropagation()}
              wrapMode="word"
              backgroundColor="transparent"
              focusedBackgroundColor="transparent"
              textColor={theme.text}
              cursorColor={theme.primary}
              placeholderColor={theme.textMuted}
            />
            <code-editor-scrollbar
              id={`${id}-scrollbar`}
              target={textarea}
              // Scrolling must not commit the edit or take the focus from it.
              onMouseDown={(event) => {
                event.preventDefault()
                event.stopPropagation()
              }}
              trackOptions={trackOptions}
              style={{ width: 1, flexShrink: 0 }}
            />
          </>
        ) : (
          <scrollbox
            key={value}
            id={`${id}-text`}
            ref={scrollRef}
            focusable={false}
            scrollY
            verticalScrollbarOptions={{ trackOptions }}
            style={{ height: HEIGHT, flexGrow: 1 }}
          >
            <text
              fg={value ? theme.text : theme.textMuted}
              wrapMode="word"
              style={{ marginRight: 1 }}
            >
              {value || "No description"}
            </text>
          </scrollbox>
        )}
      </box>
    </SettingsField>
  )
}
