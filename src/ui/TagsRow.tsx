import { MouseButton } from "@opentui/core"
import { Badge } from "./Badge"
import { LeftBar } from "./borders"
import { useTheme } from "./theme"

/** The tags of a request or folder as badges, with one more that adds a tag. */
export function TagsRow({
  id,
  rowId,
  tags = [],
  selected,
  active,
  paddingLeft,
  onActivate,
}: {
  id: string
  /** The ID of each badge, for scrolling it into view. */
  rowId: (index: number) => string
  tags?: string[]
  /** The badge with the cursor; the one after the last tag adds a tag. */
  selected?: number
  active: boolean
  paddingLeft?: number
  onActivate?: (index: number) => void
}) {
  const theme = useTheme()
  return (
    <box
      id={id}
      border={[...LeftBar.border]}
      customBorderChars={LeftBar.customBorderChars}
      borderColor={active ? theme.primary : theme.borderSubtle}
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 1,
        width: "100%",
        minWidth: 0,
        paddingLeft,
      }}
    >
      <text fg={theme.text} style={{ flexShrink: 0 }}>
        Tags:{" "}
      </text>
      <box
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          gap: 0,
          flexGrow: 1,
          minWidth: 0,
        }}
      >
        {[...tags, null].map((tag, index) => (
          <box
            key={`tag-${index}`}
            id={rowId(index)}
            style={{ flexDirection: "column", minHeight: 1, marginRight: 1 }}
            onMouseDown={(event) => {
              if (event.button !== MouseButton.LEFT || !onActivate) return
              onActivate(index)
              event.stopPropagation()
            }}
          >
            <Badge
              bg={selected === index ? theme.primary : theme.backgroundElement}
              fg={
                selected === index
                  ? theme.backgroundPanel
                  : tag === null
                    ? theme.textMuted
                    : theme.accent
              }
            >
              {tag === null ? "+ Add tag" : `#${tag}`}
            </Badge>
          </box>
        ))}
      </box>
    </box>
  )
}
