import { FolderOpen } from "lucide-react"
import { useRef, useState, type ComponentProps } from "react"
import { pickFile } from "../backend/noodle"
import { VarInput } from "./VarInput"

/** The path of a file, with a button that opens the dialog of the system. */
export function PathInput({
  dir,
  onError,
  ...input
}: ComponentProps<typeof VarInput> & {
  /** The file is a script of this collection. */
  dir?: string
  onError?: (message: string) => void
}) {
  // The request can be read again while the dialog is open.
  const latest = useRef(input)
  latest.current = input
  const [error, setError] = useState("")
  const browse = async () => {
    setError("")
    try {
      const path = await pickFile(dir)
      const { value, onChange } = latest.current
      // Another value can be that of another row, which took the place of this one.
      if (path && value === input.value) onChange(path)
    } catch (error) {
      ;(onError ?? setError)((error as Error).message)
    }
  }
  return (
    <>
      <VarInput paths={!dir} {...input} />
      {error && (
        <span className="error" role="alert" title={error}>
          {error}
        </span>
      )}
      <button
        className="icon-button browse"
        aria-label="Choose a file"
        title="Choose a file"
        // Tab reaches it from the text.
        tabIndex={-1}
        onClick={() => void browse()}
      >
        <FolderOpen size={14} />
      </button>
    </>
  )
}
