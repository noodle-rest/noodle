import type { CompletionSource } from "@codemirror/autocomplete"
import { Decoration, EditorView } from "@codemirror/view"
import { ChevronDown, Play, Search, X } from "lucide-react"
import { useMemo, useState } from "react"
import type { AppState } from "../app/useAppState"
import { CancelIcon } from "../components/CancelIcon"
import { Menu } from "../components/Menu"
import { VarInput } from "../editor/VarInput"
import { filterTags, tagCounts, tagPlaces, toggleTag } from "./runner"

const chip = Decoration.mark({ class: "tag plain" })
const sign = Decoration.replace({})

/** Shows each whole tag like those of the lists, which the cursor and Backspace take as one. */
const markTags = (known: string[]) => [
  EditorView.decorations.compute(["doc"], ({ doc }) =>
    Decoration.set(
      tagPlaces(doc.toString(), known).flatMap(({ start, end }) => [
        sign.range(start, start + 1),
        chip.range(start + 1, end),
      ]),
    ),
  ),
  // One range with its sign, which would stay behind alone.
  EditorView.atomicRanges.of(({ state }) =>
    Decoration.set(
      tagPlaces(state.doc.toString(), known).map(({ start, end }) =>
        chip.range(start, end),
      ),
    ),
  ),
]

/** The filter of both lists, and the button that starts and stops a run. */
export function RunnerBar({ app }: { app: AppState }) {
  const { runner, runBlockers, keyFor, withKey } = app
  const { items, options, change, run, running } = runner
  const { filter } = options
  const [menuAt, setMenuAt] = useState<DOMRect>()
  const tags = useMemo(() => tagCounts(items), [items])
  const known = useMemo(() => tags.map(([tag]) => tag), [tags])
  const marks = useMemo(() => markTags(known), [known])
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
  const label = running ? "Stop" : "Run"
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
          marks={marks}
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
        title={withKey(label, "request_send")}
        disabled={
          running ? run!.stopping : !runner.isReady || runBlockers.length > 0
        }
        onClick={app.startOrStopRun}
      >
        {running ? <CancelIcon /> : <Play size={14} />}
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
