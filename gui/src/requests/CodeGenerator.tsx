import { useEffect, useState } from "react"
import { hasBodyTemplate } from "../../../src/bodyTemplate"
import type { Request } from "../../../src/schema"
import { HASH_COMMENT_TARGETS } from "../../../src/ui/overlays/codeKeywords"
import { CodeEditor } from "../editor/CodeEditor"
import { Select } from "../components/controls"
import { Dialog } from "../components/Dialog"
import { ErrorMessage } from "../components/Message"
import { useCopied } from "../components/useCopied"
import { call } from "../backend/noodle"

/** Shows the request, with its unsaved changes, as client code. */
export function CodeGenerator({
  dir,
  request,
  environment,
  onClose,
}: {
  dir: string
  request: Request
  environment?: string
  onClose: () => void
}) {
  const [languages, setLanguages] = useState<
    Awaited<ReturnType<typeof call<"codeLanguages">>>
  >([])
  const [chosen, setChosen] = useState({ language: "", library: "" })
  const [fill, setFill] = useState(false)
  const [code, setCode] = useState("")
  /** Whether the code is that of the choices, not of the ones before. */
  const [ready, setReady] = useState(false)
  const [error, setError] = useState("")
  /** The code that was copied last. */
  const [copied, setCopied] = useCopied<string>()
  const { language, library } = chosen
  const { clients = [] } = languages.find(({ key }) => key === language) ?? {}
  const generates = hasBodyTemplate(request)
  const canFill = !!environment || generates
  const fail = (error: Error) => {
    setCode("")
    setReady(false)
    setError(error.message)
  }

  const choose = (list: typeof languages, key: string) =>
    setChosen({
      language: key,
      library: list.find((it) => it.key === key)!.defaultClientId,
    })
  useEffect(() => {
    call("codeLanguages", undefined).then((list) => {
      setLanguages(list)
      choose(list, list[0]!.key)
    }, fail)
  }, [])
  useEffect(() => {
    if (!language) return
    let current = true
    setReady(false)
    call("generateCode", {
      dir,
      request,
      language,
      library,
      fill,
      environment,
    }).then(
      (text) => {
        if (!current) return
        setCode(text)
        setReady(!!text)
        setError("")
      },
      (e: Error) => current && fail(e),
    )
    return () => {
      current = false
    }
  }, [dir, request, language, library, fill, environment])

  const copy = () => {
    if (ready)
      navigator.clipboard.writeText(code).then(() => setCopied(code), fail)
  }
  const toggle = () => canFill && setFill(!fill)

  return (
    <Dialog
      title="Generate code"
      className="code"
      onClose={onClose}
      keys={{ c: copy, i: toggle }}
      note={
        <>
          <button
            type="button"
            className={fill ? "btn main" : "btn"}
            aria-pressed={fill}
            disabled={!canFill}
            title={[
              generates && "Generates the $random and $time values.",
              environment
                ? `Uses the values of ${environment}. Secrets stay variables.`
                : "No environment is active.",
            ]
              .filter(Boolean)
              .join(" ")}
            onClick={toggle}
          >
            <kbd>I</kbd>
            Fill in variables
          </button>
          <button
            type="button"
            className="btn main"
            disabled={!ready}
            onClick={copy}
          >
            <kbd>C</kbd>
            {code && copied === code ? "Copied" : "Copy"}
          </button>
        </>
      }
    >
      <div className="choices">
        <Select
          aria-label="Language"
          options={languages.map(({ key, title }) => ({
            id: key,
            label: title,
          }))}
          // The list is empty until noodle answers.
          defaultValue=""
          value={language}
          onChange={(key) => choose(languages, key)}
        />
        {clients.length > 1 && (
          <Select
            aria-label="Library"
            options={clients.map(({ id, title }) => ({ id, label: title }))}
            value={library}
            onChange={(library) => setChosen({ language, library })}
          />
        )}
      </div>
      {error ? (
        <div className="failed">
          <ErrorMessage text={error} />
        </div>
      ) : (
        <CodeEditor
          label="Generated code"
          value={code}
          language={HASH_COMMENT_TARGETS.has(language) ? "script" : "code"}
        />
      )}
    </Dialog>
  )
}
