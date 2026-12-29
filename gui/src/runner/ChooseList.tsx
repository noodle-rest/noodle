import type { AppState } from "../app/useAppState"
import { shortMethod } from "../components/Palette"
import { FolderName, ownTags, Tags } from "./GroupHead"
import { groupsOf, toggled, type RunItem } from "./runner"

/** The requests that the filter leaves, to choose which ones run. */
export function ChooseList({ app }: { app: AppState }) {
  const { items, matches, free, ids, options, change, count, data } = app.runner
  const chosen = new Set(ids)
  if (!items.length) return <p className="empty">No requests here yet.</p>
  if (!free.length) return <p className="empty">No request matches.</p>
  const isOn = ({ id, hook }: RunItem) => !!hook || chosen.has(id)

  /** Checks or unchecks those of a row that can be. */
  const box = (label: string, rows: RunItem[]) => {
    const own = rows.filter(({ hook }) => !hook)
    const on = rows.filter(isOn).length
    return (
      <input
        type="checkbox"
        className="check"
        aria-label={label}
        checked={on === rows.length}
        ref={(box) => {
          if (box) box.indeterminate = on > 0 && on < rows.length
        }}
        disabled={!own.length}
        onChange={() =>
          change({
            chosen: toggled(
              items,
              options,
              own.map(({ id }) => id),
            ),
          })
        }
      />
    )
  }
  const all = options.filter.trim()
    ? `Select all ${free.length} ${free.length === 1 ? "match" : "matches"}`
    : "Select all"
  const times = data?.rows && data.rows > 1 ? `, ${data.rows} times` : ""
  return (
    // A click anywhere on a row works its box, and the arrows go on from there.
    <div
      className="choose"
      onClick={({ target }) => {
        const row = (target as Element).closest<HTMLElement>(".pickrow")
        row?.focus()
        if (row && !(target as Element).matches(".check"))
          row.querySelector<HTMLElement>(".check:enabled")?.click()
      }}
    >
      <div className="pickrow all" tabIndex={-1}>
        {box(all, free)}
        <span className="name">{all}</span>
        <span className="end" role="status">
          {count} selected{times}
        </span>
      </div>
      {/* Setup and teardown stay in view, because they run too. */}
      {groupsOf(
        items.filter((item) => item.hook || matches(item)),
        (item) => item,
      ).map(({ item, rows }) => (
        <div
          key={rows[0]!.id}
          role="group"
          aria-label={item.folders.join(" / ")}
        >
          <div className="pickrow folder-name" tabIndex={-1}>
            <FolderName item={item}>
              {box(item.folders.join(" / ") || "Not in a folder", rows)}
            </FolderName>
          </div>
          {rows.map((item) => (
            <div key={item.id} className="pickrow" tabIndex={-1}>
              {box(item.name, [item])}
              <span className={`method ${item.method}`}>
                {shortMethod(item.method)}
              </span>
              <span className="name">{item.name}</span>
              <span className="end">
                {item.hook && (
                  <span className="note">
                    always {item.hook === "setup" ? "first" : "last"}
                  </span>
                )}
                <Tags tags={ownTags(item)} />
              </span>
            </div>
          ))}
        </div>
      ))}
    </div>
  )
}
