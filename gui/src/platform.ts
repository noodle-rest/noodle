export const isMac = navigator.userAgent.includes("Mac")

/** Shortcut text for the platform: "⌘S" or "Ctrl+S", with Option "⌥⌘N" or "Ctrl+Alt+N". */
export const shortcut = (key: string, alt = false) =>
  isMac ? `${alt ? "⌥" : ""}⌘${key}` : `Ctrl+${alt ? "Alt+" : ""}${key}`
