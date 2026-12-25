import { X } from "lucide-react"
import { useRef, useState } from "react"
import { optionsOf, Select } from "./controls"
import { duplicateNames, type Row } from "./rows"
import { VarInput } from "./VarInput"

const VALUE_TYPES = optionsOf({ text: "Text", file: "File" })
const BLANK: Row = { name: "", value: "", enabled: true }

export function RowsEditor({
  rows: saved,
  onChange,
  nouns,
  uniqueNames,
  fixedNames,
  fileValues,
  body,
  variables,
}: {
  rows: Row[]
  onChange: (rows: Row[]) => void
  nouns: string
  /** The rows are stored by name, so only the last of two equal names is kept. */
  uniqueNames?: boolean
  /** The names come from elsewhere; only the values can be edited. */
  fixedNames?: boolean
  fileValues?: boolean
  /** The values are part of the body, which completes variables and generated values. */
  body?: boolean
  variables?: string[]
}) {
  // Rows without a name yet exist only here.
  const [rows, setRows] = useState(saved)
  const known = useRef(JSON.stringify(saved))
  const incoming = JSON.stringify(saved)
  if (incoming !== known.current) {
    known.current = incoming
    setRows(saved)
  }

  const duplicates = uniqueNames ? duplicateNames(rows) : new Set<string>()

  function edit(next: Row[]) {
    const named = next.filter(({ name }) => name !== "")
    const kept = uniqueNames
      ? [...new Map(named.map((row) => [row.name, row])).values()]
      : named
    known.current = JSON.stringify(kept)
    setRows(next)
    onChange(kept)
  }
  const change = (index: number, patch: Partial<Row>) =>
    edit(
      index === rows.length
        ? [...rows, { ...BLANK, ...(fileValues && { type: "text" }), ...patch }]
        : rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    )

  return (
    <div className="rows">
      {(fixedNames ? rows : [...rows, BLANK]).map((row, index) => {
        const isNew = index === rows.length
        const valueHint = row.type === "file" ? "@/path/to/file" : "Value"
        return (
          <div className="kv" tabIndex={-1} key={index}>
            <input
              type="checkbox"
              className="check"
              aria-label={`Use ${row.name || nouns}`}
              checked={row.enabled}
              disabled={isNew || fixedNames}
              onChange={(event) =>
                change(index, { enabled: event.target.checked })
              }
            />
            <input
              className="mono"
              aria-label="Name"
              aria-invalid={duplicates.has(row.name)}
              placeholder={isNew ? `Add ${nouns}` : "Name"}
              value={row.name}
              readOnly={fixedNames}
              onChange={(event) => change(index, { name: event.target.value })}
            />
            {fileValues && (
              <Select
                look="quiet"
                aria-label="Type"
                options={VALUE_TYPES}
                value={row.type ?? "text"}
                disabled={isNew}
                onChange={(type) => change(index, { type })}
              />
            )}
            {body ? (
              <VarInput
                label="Value"
                placeholder={valueHint}
                value={row.value}
                variables={variables}
                body={row.type === "file" ? undefined : "text"}
                paths={row.type === "file"}
                onChange={(value) => change(index, { value })}
              />
            ) : (
              <input
                className="mono"
                aria-label="Value"
                placeholder={valueHint}
                value={row.value}
                onChange={(event) =>
                  change(index, { value: event.target.value })
                }
              />
            )}
            {!fixedNames && (
              <button
                className="icon-button"
                aria-label={`Remove ${row.name || nouns}`}
                disabled={isNew}
                onClick={() => edit(rows.filter((_, i) => i !== index))}
              >
                <X size={14} />
              </button>
            )}
          </div>
        )
      })}
      {duplicates.size > 0 && (
        <p className="error">
          {[...duplicates].join(", ")} appears more than once. Only the last one
          is kept.
        </p>
      )}
    </div>
  )
}
