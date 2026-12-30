import { hoverTooltip } from "@codemirror/view"
import { createContext } from "react"
import type { ServeMethods } from "../../../src/app/serve"

type VariableValues = Awaited<ReturnType<ServeMethods["variableValues"]>>
export type VariableValue = VariableValues[string]

/** Reads what variables stand for in the active environment. */
export type ReadVariable = (names: string[]) => Promise<VariableValues>
export const VariableValues = createContext<ReadVariable | undefined>(undefined)

/** Asks for the value of a variable that has none, in place. */
export interface DefineVariable {
  open: (name: string, at: DOMRect) => void
  /** Tells the footer which one is at the cursor. */
  atCursor: (name?: string) => void
}
export const DefineVariables = createContext<DefineVariable | undefined>(
  undefined,
)

/** Only text, because a value can come from anywhere. */
export function valueNode(found: VariableValue) {
  const dom = document.createElement("div")
  dom.className = "value"
  dom.classList.toggle("note", !("value" in found && found.value))
  dom.textContent = valueText(found)
  return dom
}

export const valueText = (found: VariableValue) =>
  "secret" in found ? "Secret" : found.value || "Empty"

/** Shows the value of a part of the text while the pointer is on it. */
export const hoverValue = (
  find: (
    text: string,
    at: number,
  ) =>
    | {
        start: number
        end: number
        read: () => Promise<VariableValue | undefined>
      }
    | undefined,
) =>
  hoverTooltip(async (view, pos, side) => {
    // The character under the pointer.
    const part = find(view.state.doc.toString(), side < 0 ? pos - 1 : pos)
    const found = await part?.read().catch(() => undefined)
    // The pointer can be gone by now, and then nothing would close it.
    return part && found && view.dom.matches(":hover")
      ? {
          // A sign that is hidden has no place, so the name after it counts.
          pos: view.coordsAtPos(part.start, 1)?.bottom
            ? part.start
            : part.start + 1,
          end: part.end,
          create: () => ({ dom: valueNode(found) }),
        }
      : null
  })
