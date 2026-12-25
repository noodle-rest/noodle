export const isMac = navigator.userAgent.includes("Mac")

/** Shortcut text for the platform: "⌘S" or "Ctrl+S". */
export const shortcut = (key: string) => (isMac ? `⌘${key}` : `Ctrl+${key}`)
