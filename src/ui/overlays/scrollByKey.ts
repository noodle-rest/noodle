import type { ScrollBoxRenderable } from "@opentui/core"

// Handles the shared overlay scroll keys; returns false for any other key.
export function scrollByKey(
  scroll: ScrollBoxRenderable | null,
  key: string,
): boolean {
  switch (key) {
    case "up":
      scroll?.scrollBy(-1)
      return true
    case "down":
      scroll?.scrollBy(1)
      return true
    case "pageup":
      scroll?.scrollBy(-1, "viewport")
      return true
    case "pagedown":
      scroll?.scrollBy(1, "viewport")
      return true
    case "home":
      scroll?.scrollTo(0)
      return true
    case "end":
      scroll?.scrollTo(scroll.scrollHeight)
      return true
    default:
      return false
  }
}
