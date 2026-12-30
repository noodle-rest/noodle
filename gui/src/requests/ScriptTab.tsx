import { ExternalLink } from "lucide-react"
import {
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { FormatButton, WithKey } from "../components/FormatButton"
import type { ScriptPhase } from "../../../src/preRequestScript"
import type { ScriptFields } from "../../../src/schema"
import {
  SCRIPT_TABS,
  scriptText,
  withScript,
} from "../../../src/scriptAuthoring"
import { call } from "../backend/noodle"
import { optionsOf, Select, Setting } from "../components/controls"
import { Dialog } from "../components/Dialog"
import { CodeEditor, editCode } from "../editor/CodeEditor"
import { scriptSupport } from "../editor/scriptSupport"
import { completeScriptPath } from "../editor/variableSupport"
import { PathInput } from "../editor/PathInput"
import { isExternalScriptSource } from "../../../src/lang/scriptSource"
import { ScriptOrder, type Order } from "./ScriptOrder"

const SOURCES = optionsOf({ inline: "Inline", external: "External file" })
type Source = (typeof SOURCES)[number]["id"]

/** The script of one phase: its code, or the path of its file. */
export function ScriptTab({
  owner,
  id: ownerId,
  phase,
  fields,
  edit,
  dir,
  variables,
  requestIds,
  order,
  onOpenInEditor,
}: {
  /** Whose script it is. */
  owner: "request" | "folder" | "collection"
  /** Of the request, or the path of the folder; empty for a collection. */
  id: string
  phase: ScriptPhase
  fields: ScriptFields
  edit: (patch: ScriptFields) => void
  dir: string
  variables?: string[]
  /** For `noodle.runRequest`. */
  requestIds: string[]
  /** Only a request has scripts that run before its own. */
  order?: Order
  onOpenInEditor: (path: string) => void
}) {
  const { id, label } = SCRIPT_TABS.find((tab) => tab.phase === phase)!
  const value = scriptText(fields, phase)
  const withKey = useContext(WithKey)
  const isPath = value.startsWith("./")
  // An empty script does not tell which of both it is.
  const [chosen, setChosen] = useState<Source>(isPath ? "external" : "inline")
  const source =
    !value || value === "." ? chosen : isPath ? "external" : "inline"
  const [asking, setAsking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [formatError, setFormatError] = useState(false)
  /** Why the chosen file cannot be used. */
  const [pathError, setPathError] = useState<string | null>(null)

  const setScript = (text: string) => {
    setFormatError(false)
    setPathError(null)
    setChosen(source)
    const { scripts, tests } = fields
    edit(withScript({ scripts, tests }, phase, text))
  }
  const switchSource = () => {
    setScript("")
    setChosen(source === "inline" ? "external" : "inline")
  }

  useEffect(() => {
    setProblem(null)
    if (!value.trim()) return
    let current = true
    const check = async () => {
      const found = await call("scriptProblem", {
        dir,
        id: ownerId,
        scope: owner,
        phase,
        source: value,
      }).catch((error: Error) => error.message)
      if (current) setProblem(found)
    }
    const timer = setTimeout(check, 300)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [dir, owner, ownerId, phase, value])

  const support = useMemo(
    () =>
      scriptSupport(phase, { environmentKeys: variables ?? [], requestIds }),
    [phase, variables, requestIds],
  )
  const completePath = useMemo(() => completeScriptPath(dir), [dir])

  // The script on the screen, or none once this tab is closed.
  const latest = useRef<ScriptFields>(null)
  useLayoutEffect(() => {
    latest.current = fields
    return () => {
      latest.current = null
    }
  }, [fields])
  const format = async (pane: HTMLElement) => {
    const edits = await call("formatScript", { source: value, phase }).catch(
      () => null,
    )
    if (latest.current !== fields) return // A newer draft stays as it is.
    setFormatError(!edits)
    if (edits) editCode(pane, edits)
  }

  return (
    <>
      {!!order?.before.length && <ScriptOrder {...order} />}
      {source === "inline" ? (
        <CodeEditor
          label={label}
          language="javascript"
          extension={support}
          value={value}
          onChange={setScript}
        />
      ) : (
        <div className="settings table">
          <Setting
            field={id}
            label="File"
            help="A .js file, from the folder of the collection"
          >
            {(field) => (
              <div className="field">
                <PathInput
                  {...field}
                  dir={dir}
                  onError={setPathError}
                  label="File"
                  placeholder="./scripts/example.js"
                  value={value}
                  complete={completePath}
                  onChange={(text) =>
                    setScript(
                      !text || text === "." || text.startsWith("./")
                        ? text
                        : `./${text}`,
                    )
                  }
                />
              </div>
            )}
          </Setting>
        </div>
      )}
      {/* Over the end of the script, so that a problem does not move it. */}
      <div className="toolbar" tabIndex={-1} data-field={id}>
        {(pathError || problem || formatError) && (
          <p
            className="error body-problem"
            role="status"
            title={pathError ?? problem ?? undefined}
          >
            {formatError && "Not formatted. "}
            {pathError ?? problem ?? "The script is not valid."}
          </p>
        )}
        <Select
          look="quiet"
          up
          aria-label="Script source"
          options={SOURCES}
          value={source}
          onChange={(next) => {
            if (next === source) return
            if (value) setAsking(true)
            else switchSource()
          }}
        />
        {source === "inline" && (
          <FormatButton onFormat={(pane) => void format(pane)} />
        )}
        {isExternalScriptSource(value) && (
          <button
            type="button"
            className="icon-button"
            data-action="script_open_external"
            aria-label="Open in editor"
            title={withKey("Open in editor", "script_open_external")}
            onClick={() => onOpenInEditor(value)}
          >
            <ExternalLink size={14} />
          </button>
        )}
      </div>
      {asking && (
        <Dialog
          title={
            source === "inline"
              ? "Use a file instead?"
              : "Write it here instead?"
          }
          confirm="Replace"
          danger
          onClose={() => setAsking(false)}
          onConfirm={switchSource}
        >
          <p>
            {source === "inline"
              ? `This removes the script from the ${owner}.`
              : `The ${owner} stops using the file, which stays in the collection.`}
          </p>
        </Dialog>
      )}
    </>
  )
}
