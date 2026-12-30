import { Select } from "../components/controls"
import { RowsEditor } from "../components/RowsEditor"
import { colorOptions } from "./colors"
import type { Environments } from "./useEnvironments"

/** The letters of the jump mode. */
export const ENVIRONMENT_JUMPS = { name: "m", color: "c", variables: "v" }

export function EnvironmentEditor({
  environments,
}: {
  environments: Environments
}) {
  const { name, visit, current, edit, reveal } = environments
  if (!current)
    return (
      <>
        <div className="url" />
        <p className="empty">
          {name ? "Loading…" : "No environments yet. Create one in the list."}
        </p>
      </>
    )
  const { draft } = current
  return (
    <>
      <div className="url" data-pane="url" tabIndex={-1}>
        <div className="title" data-jump={ENVIRONMENT_JUMPS.name}>
          <input
            aria-label="Environment name"
            placeholder="Environment name"
            spellCheck={false}
            value={draft.name}
            onChange={(event) => edit({ name: event.target.value })}
          />
        </div>
        <Select
          look="badge"
          jump={ENVIRONMENT_JUMPS.color}
          aria-label="Color"
          options={colorOptions()}
          value={draft.color ?? ""}
          onChange={(color) => edit({ color: color || undefined })}
        />
      </div>
      <section
        className="pane"
        data-pane="request"
        data-jump={ENVIRONMENT_JUMPS.variables}
        aria-label="Variables"
        tabIndex={-1}
      >
        <RowsEditor
          key={visit}
          nouns="variable"
          rows={draft.rows}
          onChange={(rows) =>
            edit({
              rows: rows.map((row) => ({
                ...row,
                type: row.type === "secret" ? "secret" : "text",
              })),
            })
          }
          reveal={reveal}
        />
      </section>
    </>
  )
}
