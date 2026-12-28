/** The pages, with their names in the terminal app. */
export const APP_PAGES = {
  appearance: "Appearance",
  behavior: "Behavior",
  proxy: "Proxy",
  collections: "Collections",
  keyboard: "Keyboard",
}
export const COLLECTION_PAGES = {
  general: "General",
  auth: "Auth",
  scripts: "Scripts",
  "collection-proxy": "Proxy",
  certificates: "Certificates",
}
export type AppPage = keyof typeof APP_PAGES
export type CollectionPage = keyof typeof COLLECTION_PAGES
export type SettingsPage = AppPage | CollectionPage

export const isCollectionPage = (page: SettingsPage): page is CollectionPage =>
  page in COLLECTION_PAGES
