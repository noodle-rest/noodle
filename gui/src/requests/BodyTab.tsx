import { WandSparkles } from "lucide-react"
import { useEffect, useState } from "react"
import type { BodyType, FormEntry, Request } from "../../../src/schema"
import {
  applyCodeEdits,
  formatJsonCode,
} from "../../../src/ui/editor/codeFormatting"
import { call } from "../backend/noodle"
import { Select, optionsOf, Setting } from "../components/controls"
import { RowsEditor } from "../components/RowsEditor"
import { CodeEditor } from "../editor/CodeEditor"
import { VarInput } from "../editor/VarInput"
import type { Edit } from "./RequestPane"

const BODY_TYPES: Record<BodyType, string> = {
  none: "None",
  json: "JSON",
  xml: "XML",
  multipart: "Multipart Form",
  urlencoded: "Form URL-Encoded",
  binary: "Binary",
}

export function BodyTab({
  request,
  edit,
  variables,
  dir,
  environment,
}: {
  request: Request
  edit: Edit
  variables?: string[]
  dir: string
  environment?: string
}) {
  const [formatError, setFormatError] = useState(false)
  const type = request.bodyType ?? "json"
  const body = request.body ?? ""
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    if (type !== "json") return
    let current = true
    const check = async () => {
      const found = await call("bodyProblem", { dir, environment, body }).catch(
        () => null,
      )
      if (current) setProblem(found)
    }
    const timer = setTimeout(check, 300)
    return () => {
      current = false
      clearTimeout(timer)
    }
    // New variable names mean that the environment was read again.
  }, [dir, environment, variables, body, type])
  const setBody = (next: string) => {
    setFormatError(false)
    edit({ body: next })
  }
  return (
    <>
      {type === "json" || type === "xml" ? (
        <CodeEditor
          template
          variables={variables}
          label="Request body"
          language={type}
          value={body}
          onChange={setBody}
        />
      ) : type === "multipart" || type === "urlencoded" ? (
        <RowsEditor
          key={type}
          body
          variables={variables}
          nouns="field"
          fileValues={type === "multipart"}
          rows={request.formData ?? []}
          onChange={(rows) =>
            edit({
              formData: rows.map((row): FormEntry => ({
                ...row,
                type: row.type === "file" ? "file" : "text",
              })),
            })
          }
        />
      ) : type === "binary" ? (
        <div className="settings table">
          <Setting
            field="filePath"
            label="File"
            help="@/ stands for your home folder."
          >
            {(field) => (
              <div className="field">
                <VarInput
                  {...field}
                  paths
                  label="File"
                  placeholder="@/path/to/file"
                  value={request.filePath ?? ""}
                  variables={variables}
                  onChange={(filePath) => edit({ filePath })}
                />
              </div>
            )}
          </Setting>
        </div>
      ) : (
        <p className="empty">This request has no body.</p>
      )}
      {/* Over the end of the body, so that a problem does not move it. */}
      <div className="toolbar" tabIndex={-1} data-field="body">
        {type === "json" && (problem || formatError) && (
          <p
            className="error body-problem"
            role="status"
            title={problem ?? undefined}
          >
            {formatError && "Not formatted. "}
            {problem ?? "The body is not valid JSON."}
          </p>
        )}
        <Select
          look="quiet"
          up
          aria-label="Body type"
          options={optionsOf(BODY_TYPES)}
          value={type}
          onChange={(bodyType) => edit({ bodyType })}
        />
        {type === "json" && (
          <button
            className="icon-button"
            data-action="format"
            aria-label="Format"
            title="Format"
            onClick={() => {
              const edits = formatJsonCode(body)
              if (edits) setBody(applyCodeEdits(body, edits))
              else setFormatError(true)
            }}
          >
            <WandSparkles size={13} />
          </button>
        )}
      </div>
    </>
  )
}
