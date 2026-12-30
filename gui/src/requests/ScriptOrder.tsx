import { ChevronRight } from "lucide-react"
import { Fragment } from "react"

export interface Order {
  /** Whose scripts run before this one; the path of the collection is "". */
  before: { path: string; name: string }[]
  /** The name of the request. */
  name: string
  onOpen: (path: string) => void
}

/** In which order the scripts of a phase run, over that of the request. */
export const ScriptOrder = ({ before, name, onOpen }: Order) => (
  <nav className="script-order" aria-label="Execution order">
    {before.map((step, index) => (
      <Fragment key={step.path}>
        <button
          type="button"
          title={`Open the script of the ${step.path ? "folder" : "collection"}`}
          onClick={() => onOpen(step.path)}
        >
          <b>{index + 1}</b>
          <span>{step.name}</span>
        </button>
        <ChevronRight size={12} />
      </Fragment>
    ))}
    <button
      type="button"
      aria-current="step"
      data-action="script_execution_order"
    >
      <b>{before.length + 1}</b>
      <span>{name}</span>
    </button>
  </nav>
)
