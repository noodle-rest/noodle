import {
  MouseButton,
  type ScrollBoxRenderable,
  type TextareaRenderable,
} from "@opentui/core"
import { useKeymap } from "@opentui/keymap/react"
import { useRenderer } from "@opentui/react"
import { useContext, useEffect, useMemo, useRef, useState } from "react"
import { createCodeEditorSyntaxStyle } from "./editor/codeEditorStyles"
import { ScriptAuthoringContext } from "./editor/ScriptEditor"
import { useTheme } from "./theme"

const SCROLL_KEYS: Record<string, [number, "viewport" | undefined]> = {
  up: [-1, undefined],
  down: [1, undefined],
  pageup: [-1, "viewport"],
  pagedown: [1, "viewport"],
}

/** A whole tab of Markdown: formatted, and its source while it is edited. Variables stay as text. */
export function DocumentationField({
  id,
  value = "",
  active,
  editing,
  onChange,
  onActivate,
}: {
  id: string
  value?: string
  active: boolean
  editing: boolean
  onChange: (value: string) => void
  onActivate?: () => void
}) {
  const theme = useTheme()
  const renderer = useRenderer()
  const overlayActive = useContext(ScriptAuthoringContext)?.overlayActive
  const [textarea, setTextarea] = useState<TextareaRenderable | null>(null)
  const scrollRef = useRef<ScrollBoxRenderable | null>(null)
  const keymap = useKeymap()
  const syntaxStyle = useMemo(
    () => createCodeEditorSyntaxStyle(theme, renderer.nativeScene),
    [theme, renderer],
  )
  useEffect(() => () => syntaxStyle.destroy(), [syntaxStyle])
  useEffect(() => {
    if (!active || editing) return
    return keymap.intercept(
      "key",
      ({ event }) => {
        const box = scrollRef.current
        const scroll = SCROLL_KEYS[event.name]
        if (
          !box ||
          !scroll ||
          event.ctrl ||
          event.meta ||
          event.option ||
          keymap.getData("app.jump") === "active" ||
          keymap.getData("app.overlay") !== "none"
        )
          return
        box.scrollBy(...scroll)
        event.preventDefault()
        event.stopPropagation()
      },
      { priority: 120 },
    )
  }, [active, editing, keymap])

  const trackOptions = {
    backgroundColor: theme.background,
    foregroundColor: theme.borderActive,
  }

  return (
    <box
      id={id}
      style={{
        flexDirection: "row",
        flexGrow: 1,
        flexBasis: 0,
        minHeight: 0,
        minWidth: 0,
        paddingLeft: 1,
        backgroundColor: editing ? theme.backgroundElement : undefined,
      }}
      onMouseDown={(event) => {
        // Without an edit to start, the click only focuses the pane.
        if (event.button !== MouseButton.LEFT || (!editing && !onActivate))
          return
        // Its own clicks must not reach the pane, which ends the edit.
        event.stopPropagation()
        if (!editing) onActivate?.()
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
              height: "100%",
              flexGrow: 1,
              flexBasis: 0,
              marginRight: 1,
            }}
            keyBindings={[{ name: "return", shift: true, action: "newline" }]}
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
            // Scrolling must not take the focus from the text.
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
          style={{ flexGrow: 1, minHeight: 0 }}
        >
          {value ? (
            <markdown
              content={value}
              syntaxStyle={syntaxStyle}
              fg={theme.text}
              tableOptions={{
                widthMode: "content",
                cellPaddingX: 1,
                borderColor: theme.borderSubtle,
              }}
              style={{ marginRight: 1 }}
            />
          ) : (
            <text fg={theme.textMuted} wrapMode="word">
              {onActivate
                ? "No documentation yet. Press Enter to write it in Markdown."
                : "No documentation."}
            </text>
          )}
        </scrollbox>
      )}
    </box>
  )
}
