import { Eye, EyeOff, Lock, LockOpen, X } from "lucide-react"
import type { CompletionSource } from "@codemirror/autocomplete"
import { Fragment, useRef, useState } from "react"
import { optionsOf, Select, type Option } from "./controls"
import { duplicateNames, type Row } from "./rows"
import { PathInput } from "../editor/PathInput"
import { VarInput } from "../editor/VarInput"

const VALUE_TYPES = optionsOf({ text: "Text", file: "File" })
const BLANK: Row = { name: "", value: "", enabled: true }

/** The hint in a value: a secret arrives without its value. */
function hintOf({ type, status, value, enabled }: Row): string {
  if (type === "file") return "@/path/to/file"
  if (status === "process")
    return type === "secret" ? "Set by the process environment" : "New value"
  if (status === "keychain") return "••••••••"
  return isMissing({ type, status, value, enabled })
    ? "No value stored"
    : "Value"
}
const isMissing = ({
  type,
  status = "missing",
  value,
  enabled,
}: Omit<Row, "name">) =>
  type === "secret" && status === "missing" && enabled && !value

export function RowsEditor({
  rows: saved,
  onChange,
  nouns,
  uniqueNames,
  fixedNames,
  fileValues,
  body,
  hidden,
  variables,
  reveal,
  labels = { name: "Name", value: "Value" },
  complete = {},
  choices,
  problem,
}: {
  rows: Row[]
  onChange: (rows: Row[]) => void
  nouns: string
  /** The rows are stored by name, so only the last of two equal names is kept. */
  uniqueNames?: boolean
  /** The names come from elsewhere; only the values can be edited. */
  fixedNames?: boolean
  fileValues?: boolean
  /** The values are part of the body, which completes generated values too. */
  body?: boolean
  /** The values are secrets; only their variables show. */
  hidden?: boolean
  variables?: string[]
  /** The rows can be secrets; this reads the value of a stored one. */
  reveal?: (name: string) => Promise<string | void>
  labels?: { name: string; value: string }
  /** Completes a text that has no variables. */
  complete?: { name?: CompletionSource; value?: CompletionSource }
  /** A list in each row, which starts with its first option. */
  choices?: {
    label: string
    options: Option<string>[]
    /** After the value, instead of between the name and the value. */
    last?: boolean
    /** Whether the row has a value with this option. */
    hasValue?: (choice: string) => boolean
  }
  /** What is wrong with a row; it shows once none of its texts is in use. */
  problem?: (row: Row) => string | undefined
}) {
  // Rows without a name yet exist only here.
  const [rows, setRows] = useState(saved)
  /** The one secret in view, until the focus leaves its row. */
  const [shown, setShown] = useState<{
    index: number
    text: string
    stored?: string
  }>()
  // An object lists names like "1" first, so another order is no change there.
  const textOf = (rows: Row[]) =>
    JSON.stringify(
      uniqueNames ? rows.toSorted((a, b) => (a.name < b.name ? -1 : 1)) : rows,
    )
  const known = useRef(textOf(saved))
  const incoming = textOf(saved)
  if (incoming !== known.current) {
    known.current = incoming
    setRows(saved)
    if (shown) {
      const { index } = shown
      // Another app may have put another variable in its place. If not, a save
      // may have replaced the stored value that is in view.
      const isSame = rows[index]?.name.trim() === saved[index]?.name.trim()
      setShown(isSame ? { ...shown, stored: undefined } : undefined)
    }
  }

  /** The rows now, for an answer that comes later. */
  const latest = useRef(rows)
  latest.current = rows

  // Header names are sent as they are, without replacing variables.
  const hasPlainNames = !!(reveal || fixedNames || uniqueNames)
  const duplicates =
    uniqueNames || reveal ? duplicateNames(rows) : new Set<string>()

  function edit(next: Row[]) {
    // A saved variable keeps its secret while its name is being typed again.
    const named = next.filter(({ name, origin }) => name !== "" || origin)
    const kept = uniqueNames
      ? [...new Map(named.map((row) => [row.name, row])).values()]
      : named
    known.current = textOf(kept)
    setRows(next)
    onChange(kept)
  }
  const change = (index: number, patch: Partial<Row>) =>
    edit(
      index === rows.length
        ? [
            ...rows,
            {
              ...BLANK,
              ...((fileValues || reveal) && { type: "text" }),
              ...(choices && { choice: choices.options[0]!.id }),
              ...patch,
            },
          ]
        : rows.map((row, i) => (i === index ? { ...row, ...patch } : row)),
    )

  /** Counts the clicks on an eye; only the last one counts. */
  const clicks = useRef(0)
  async function toggleShown(line: HTMLElement, row: Row, index: number) {
    // Safari's engine does not focus a clicked button.
    if (!line.contains(document.activeElement)) line.focus()
    const click = ++clicks.current
    if (shown?.index === index && shown.text) return setShown(undefined)
    const stored = row.value ? undefined : await reveal!(row.origin!)
    const text = row.value || stored
    // The row may have changed or moved while the vault answered.
    if (latest.current[index] !== row || click !== clicks.current) return
    if (text && line.contains(document.activeElement))
      setShown({ index, text, stored: stored || undefined })
  }

  return (
    <div
      className={reveal ? "rows secrets" : choices ? "rows choices" : "rows"}
    >
      {(fixedNames ? rows : [...rows, BLANK]).map((row, index) => {
        const isNew = index === rows.length
        const nameHint = isNew ? `Add ${nouns}` : labels.name
        const valueHint = reveal || fileValues ? hintOf(row) : labels.value
        const stored = row.status === "keychain" || row.status === "process"
        const fixed = row.type === "secret" && row.status === "process"
        const isShown = shown?.index === index
        // A text field would drop the line breaks, of a private key for example.
        const isLong = isShown && /[\r\n]/.test(shown.stored ?? "")
        const hasEye =
          stored || (row.type === "secret" && (!!row.value || isShown))
        const valueInput = (
          <input
            aria-label="Value"
            // Also after it stops being a secret, until it is saved.
            type={
              (row.type === "secret" || row.status) && !isShown
                ? "password"
                : "text"
            }
            autoComplete="off"
            placeholder={valueHint}
            value={isShown ? shown.text : row.value}
            readOnly={fixed || isLong}
            onChange={({ target: { value } }) => {
              if (isShown) setShown({ ...shown, text: value })
              // The stored value again is no change.
              const same = isShown && value === shown.stored
              change(index, { value: same ? "" : value })
            }}
          />
        )
        const isSecret = row.type === "secret"
        // Without a text, the dots of the stored value are back.
        const isOpen = isShown && !!shown.text
        const eyeLabel = `${isOpen ? "Hide" : "Reveal"} ${row.name}`
        const choice = row.choice ?? choices?.options[0]!.id
        const choiceList = choices && (
          <Select
            look="quiet"
            aria-label={choices.label}
            options={choices.options}
            value={choice}
            disabled={isNew}
            onChange={(choice) => change(index, { choice })}
          />
        )
        const wrong = isNew ? undefined : problem?.(row)
        return (
          <Fragment key={index}>
            <div
              className={isNew ? "kv new" : fixed ? "kv process" : "kv"}
              tabIndex={-1}
              // Whether the row is part of what gets saved.
              data-kept={!!(row.name || row.origin)}
              onBlur={({ currentTarget, relatedTarget }) => {
                if (isShown && !currentTarget.contains(relatedTarget))
                  setShown(undefined)
              }}
            >
              {!fixedNames && (
                <input
                  type="checkbox"
                  className="check"
                  aria-label={`Use ${row.name || nouns}`}
                  checked={row.enabled}
                  disabled={isNew}
                  onChange={(event) =>
                    change(index, { enabled: event.target.checked })
                  }
                />
              )}
              {hasPlainNames ? (
                <input
                  className="field mono key"
                  aria-label={labels.name}
                  aria-invalid={duplicates.has(row.name) || isMissing(row)}
                  placeholder={nameHint}
                  value={row.name}
                  readOnly={fixedNames || fixed}
                  onChange={({ target }) =>
                    change(index, { name: target.value })
                  }
                />
              ) : (
                <div className="field key">
                  <VarInput
                    label={labels.name}
                    placeholder={nameHint}
                    value={row.name}
                    variables={variables}
                    complete={complete.name}
                    onChange={(name) => change(index, { name })}
                  />
                </div>
              )}
              {!choices?.last && choiceList}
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
              {reveal ? (
                <div className="field mono">
                  {valueInput}
                  {hasEye && (
                    <button
                      className="icon-button eye"
                      aria-label={eyeLabel}
                      title={eyeLabel}
                      aria-pressed={isOpen}
                      tabIndex={-1}
                      // The focus stays where it is, in the text for example.
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={(event) =>
                        void toggleShown(
                          event.currentTarget.closest<HTMLElement>(".kv")!,
                          row,
                          index,
                        )
                      }
                    >
                      {isOpen ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                  )}
                </div>
              ) : choices?.hasValue?.(choice!) === false ? (
                <span className="no-value" />
              ) : (
                <div className="field">
                  {row.type === "file" ? (
                    <PathInput
                      label={labels.value}
                      placeholder={valueHint}
                      value={row.value}
                      variables={variables}
                      onChange={(value) => change(index, { value })}
                    />
                  ) : (
                    <VarInput
                      label={labels.value}
                      placeholder={valueHint}
                      value={row.value}
                      variables={variables}
                      body={body ? "text" : undefined}
                      hidden={hidden}
                      complete={complete.value}
                      onChange={(value) => change(index, { value })}
                    />
                  )}
                </div>
              )}
              {choices?.last && choiceList}
              {reveal && (
                <button
                  className={isSecret ? "flip secret" : "flip"}
                  aria-label={`Type: ${isSecret ? "Secret" : "Plain"}`}
                  title={isSecret ? "Secret" : "Plain"}
                  disabled={isNew}
                  onClick={() =>
                    change(index, { type: isSecret ? "text" : "secret" })
                  }
                >
                  {isSecret ? <Lock size={14} /> : <LockOpen size={14} />}
                </button>
              )}
              {!fixedNames && (
                <button
                  className="icon-button remove"
                  aria-label={`Remove ${row.name || nouns}`}
                  disabled={isNew}
                  onClick={() => {
                    setShown(undefined)
                    edit(rows.filter((_, i) => i !== index))
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
            {wrong && (
              <p className="error" role="status">
                {wrong}
              </p>
            )}
          </Fragment>
        )
      })}
      {duplicates.size > 0 && (
        <p className="error">
          {[...duplicates].join(", ")} appears more than once.{" "}
          {uniqueNames
            ? "Only the last one is kept."
            : "Rename or remove one to save."}
        </p>
      )}
    </div>
  )
}
