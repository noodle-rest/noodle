import { WandSparkles } from "lucide-react"
import { createContext, useContext } from "react"
import type { ActionName } from "../keyboard/keys"

/** Adds the key of an action to a title. */
export const WithKey = createContext<
  (label: string, name: ActionName) => string
>((label) => label)

/** Formats the text of its pane. */
export const FormatButton = ({
  onFormat,
}: {
  onFormat: (pane: HTMLElement) => void
}) => (
  <button
    type="button"
    className="icon-button"
    data-action="format"
    aria-label="Format"
    title={useContext(WithKey)("Format", "editor_format")}
    onClick={({ currentTarget }) =>
      onFormat(currentTarget.closest<HTMLElement>(".pane")!)
    }
  >
    <WandSparkles size={13} />
  </button>
)
