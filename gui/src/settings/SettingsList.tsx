import { APP_PAGES, COLLECTION_PAGES, type SettingsPage } from "./pages"

export function SettingsList({
  page,
  collection,
  onSelect,
}: {
  page: SettingsPage
  /** The name of the open collection. */
  collection?: string
  onSelect: (page: SettingsPage) => void
}) {
  const group = (
    title: string,
    pages: Partial<Record<SettingsPage, string>>,
  ) => (
    <section aria-label={title}>
      <h3 className="row-group name">{title}</h3>
      <ul style={{ "--depth": 0 } as React.CSSProperties}>
        {(Object.keys(pages) as SettingsPage[]).map((id) => (
          <li key={id}>
            <button
              className="row"
              aria-current={id === page}
              onClick={() => onSelect(id)}
            >
              <span className="name">{pages[id]}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
  return (
    <>
      {group("Noodle", APP_PAGES)}
      {collection !== undefined && group(collection, COLLECTION_PAGES)}
    </>
  )
}
