import { hoverTooltip } from "@codemirror/view"
import { createContext } from "react"
import type { ServeMethods } from "../../../src/app/serve"

export type VariableValue = Awaited<ReturnType<ServeMethods["variableValue"]>>

/** Reads what a variable stands for in the active environment. */
export type ReadVariable = (name: string) => Promise<VariableValue>
export const VariableValues = createContext<ReadVariable | undefined>(undefined)

/** Only text, because a value can come from anywhere. */
export function valueNode(found: VariableValue) {
  const dom = document.createElement("div")
  dom.className = "value"
  const isValue = "value" in found && found.value !== ""
  dom.classList.toggle("note", !isValue)
  dom.textContent = isValue
    ? found.value
    : "secret" in found
      ? "Secret"
      : "Empty"
  return dom
}

/** Shows the value of a part of the text while the pointer is on it. */
export const hoverValue = (
  find: (
    text: string,
    at: number,
  ) =>
    | { start: number; end: number; read: () => Promise<VariableValue> }
    | undefined,
) =>
  hoverTooltip(async (view, pos, side) => {
    // The character under the pointer.
    const part = find(view.state.doc.toString(), side < 0 ? pos - 1 : pos)
    const found = await part?.read().catch(() => undefined)
    // The pointer can be gone by now, and then nothing would close it.
    return part && found && view.dom.matches(":hover")
      ? {
          pos: part.start,
          end: part.end,
          create: () => ({ dom: valueNode(found) }),
        }
      : null
  })
