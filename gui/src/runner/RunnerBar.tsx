import type { CompletionSource } from "@codemirror/autocomplete"
import { ChevronDown, Play, Search, X } from "lucide-react"
import { useMemo, useState } from "react"
import type { AppState } from "../app/useAppState"
import { CancelIcon } from "../components/CancelIcon"
import { Menu } from "../components/Menu"
import { VarInput } from "../editor/VarInput"
import { filterTags, tagCounts, toggleTag } from "./runner"

/** The filter of both lists, and the button that starts and stops a run. */
export function RunnerBar({ app }: { app: AppState }) {
  const { runner, runBlockers, keyFor, withKey } = app
  const { items, options, change, run, running, count } = runner
  const { filter } = options
  const [menuAt, setMenuAt] = useState<DOMRect>()
  const tags = useMemo(() => tagCounts(items), [items])
  const known = tags.map(([tag]) => tag)
  const inFilter = filterTags(filter, known)
  const setFilter = (filter: string) => change({ filter })
  const complete = useMemo<CompletionSource>(
    () =>
      ({ state, pos }) => {
        const at = state.sliceDoc(0, pos).lastIndexOf("#")
        if (at < 0) return null
        const options = tags.map(([tag, count]) => ({
          label: `#${tag}`,
          detail: `${count}`,
          apply: `#${tag} `,
        }))
        return { from: at, options }
      },
    [tags],
  )
  const label = running ? "Stop" : `Run ${count}`
  return (
    <div className="url find" data-pane="url" tabIndex={-1}>
      <div className="parts">
        <Search size={14} />
        <VarInput
          label="Filter requests"
          placeholder="Filter by name, folder, or tag"
          jump="u"
          value={filter}
          complete={complete}
          onChange={setFilter}
        />
        {filter && (
          <button
            className="icon-button"
            aria-label="Clear the filter"
            title="Clear the filter"
            onClick={() => setFilter("")}
          >
            <X size={14} />
          </button>
        )}
        {tags.length > 0 && (
          <button
            className="field pick quiet"
            aria-haspopup="listbox"
            aria-expanded={!!menuAt}
            title="Filter by a tag"
            onClick={({ currentTarget }) => {
              currentTarget.focus() // Safari's engine does not focus a clicked button.
              setMenuAt(currentTarget.getBoundingClientRect())
            }}
          >
            <span className="name">Tags</span>
            <ChevronDown size={14} />
          </button>
        )}
      </div>
      <button
        className="outline keyed send"
        aria-label={label}
        title={withKey(running ? "Stop" : "Run", "request_send")}
        disabled={
          running ? run!.stopping : !runner.isReady || runBlockers.length > 0
        }
        onClick={app.startOrStopRun}
      >
        {running ? <CancelIcon /> : <Play size={14} />}
        {label}
        <kbd>{keyFor("request_send")}</kbd>
      </button>
      {menuAt && (
        <Menu
          label="Tags"
          x={menuAt.left}
          y={menuAt.bottom + 4}
          items={tags.map(([tag, count]) => ({
            label: tag,
            badge: <small>{count}</small>,
            chosen: inFilter.includes(tag),
            run: () => setFilter(toggleTag(filter, tag, known)),
          }))}
          onClose={() => setMenuAt(undefined)}
        />
      )}
    </div>
  )
}
