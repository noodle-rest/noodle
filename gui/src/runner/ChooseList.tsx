import { FolderOpen } from "lucide-react"
import type { TreeItem } from "../backend/noodle"
import { shortMethod } from "../components/Palette"
import type { AppState } from "../app/useAppState"
import { allRequests } from "../requests/tree"
import { toggled } from "./runner"

/** The requests of the collection, to choose which ones run. */
export function ChooseList({ app }: { app: AppState }) {
  const { runner, collection } = app
  const { eligible, options, change, running } = runner
  const { hooks, tags, tree } = collection!
  const hookIds = [hooks.setup, hooks.teardown]
  const chosen = new Set(runner.ids)
  const isOn = (id: string) => chosen.has(id) || hookIds.includes(id)

  const rows = (items: TreeItem[], depth: number) =>
    items.map((item) => {
      const isFolder = item.type === "folder"
      const inside = isFolder
        ? allRequests(item.children).map(({ id }) => id)
        : [item.id]
      if (!inside.length) return null
      const free = inside.filter((id) => eligible.has(id))
      const on = inside.filter(isOn).length
      const isOff = !on && !free.length
      return (
        <div key={isFolder ? item.path : item.id} role="presentation">
          <div
            className={`pickrow ${isOff ? "off" : ""}`}
            style={{ "--depth": depth } as React.CSSProperties}
            tabIndex={-1}
            onClick={({ currentTarget, target }) => {
              currentTarget.focus() // The arrows go on from here.
              if (!(target as Element).matches(".check"))
                currentTarget
                  .querySelector<HTMLElement>(".check:enabled")
                  ?.click()
            }}
          >
            <input
              type="checkbox"
              className="check"
              aria-label={item.name}
              checked={on === inside.length}
              ref={(box) => {
                if (box) box.indeterminate = on > 0 && on < inside.length
              }}
              disabled={running || !free.length}
              onChange={() =>
                change({ chosen: toggled(collection!, options, free) })
              }
            />
            {isFolder ? (
              <FolderOpen size={16} />
            ) : (
              <span className={`method ${item.method}`}>
                {shortMethod(item.method)}
              </span>
            )}
            <span className="name">{item.name}</span>
            {!isFolder && (
              <span className="end">
                {item.id === hooks.setup && (
                  <span className="note">always first</span>
                )}
                {item.id === hooks.teardown && (
                  <span className="note">always last</span>
                )}
                {tags[item.id]?.map((tag) => (
                  <span key={tag} className="tag plain">
                    {tag}
                  </span>
                ))}
              </span>
            )}
          </div>
          {isFolder && rows(item.children, depth + 1)}
        </div>
      )
    })
  return <>{rows(tree, 0)}</>
}
