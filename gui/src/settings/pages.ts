/** The pages of the settings window, with their names in the terminal app. */
export const APP_PAGES = {
  appearance: "Appearance",
  behavior: "Behavior",
  proxy: "Proxy",
  collections: "Collections",
  keyboard: "Keyboard",
  /** At the bottom, apart from the settings. */
  about: "About",
}
export type AppPage = keyof typeof APP_PAGES

/** The tabs of an open collection, with the letters of the jump mode. */
export const COLLECTION_JUMPS = {
  General: "m",
  Auth: "a",
  "Pre Script": "d",
  "Post Script": "f",
  Tests: "j",
  Documentation: "w",
  Proxy: "p",
  Certificates: "c",
  Cookies: "k",
}
export type CollectionTab = keyof typeof COLLECTION_JUMPS
export const COLLECTION_TABS = Object.keys(COLLECTION_JUMPS) as CollectionTab[]
