import { FolderOpen } from "lucide-react"
import { useRef, useState, type ComponentProps } from "react"
import { pickFile, type PathSetting } from "../backend/noodle"
import { settingPaths } from "./variableSupport"
import { VarInput } from "./VarInput"

/** The path of a file, with a button that opens the dialog of the system. */
export function PathInput({
  dir,
  setting,
  onError,
  ...input
}: ComponentProps<typeof VarInput> & {
  /** The file is a script of this collection. */
  dir?: string
  /** The path is one of the settings, which have no variables. */
  setting?: PathSetting
  onError?: (message: string) => void
}) {
  // The request can be read again while the dialog is open.
  const latest = useRef(input)
  latest.current = input
  const [error, setError] = useState("")
  const label = setting === "folder" ? "Choose a folder" : "Choose a file"
  const browse = async () => {
    setError("")
    try {
      const path = await pickFile(dir, setting)
      const { value, onChange } = latest.current
      // Another value can be that of another row, which took the place of this one.
      if (path && value === input.value) onChange(path)
    } catch (error) {
      ;(onError ?? setError)((error as Error).message)
    }
  }
  return (
    <>
      <VarInput
        paths={!dir && !setting}
        complete={setting && settingPaths[setting]}
        {...input}
      />
      {error && (
        <span className="error" role="alert" title={error}>
          {error}
        </span>
      )}
      <button
        type="button"
        className="icon-button browse"
        aria-label={label}
        title={label}
        // Outside a dialog, Tab goes to the next text or pane.
        tabIndex={-1}
        onClick={() => void browse()}
      >
        <FolderOpen size={14} />
      </button>
    </>
  )
}
