import { FolderOpen } from "lucide-react"
import { useRef, type ComponentProps } from "react"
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
  const browse = async () => {
    try {
      const path = await pickFile(dir)
      if (path) latest.current.onChange(path)
    } catch (error) {
      if (!onError) throw error
      onError((error as Error).message)
    }
  }
  return (
    <>
      <VarInput paths={!dir} {...input} />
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
