import { createContext, type ReactNode } from "react"
import { suggestedResponseFilename } from "../../../src/responseBody"
import type { LargeValue } from "../../../src/ui/largeValue"
import type { ActionName } from "../keyboard/keys"

/** What Enter does with the long value at the cursor; a row of Visual only opens. */
export type AtValue = "show all" | "hide" | "row"

/** What a long value can do, wherever a body shows it. */
export interface ValueActions {
  copy: (value: LargeValue) => Promise<boolean>
  save: (value: LargeValue) => Promise<boolean>
  /** Tells the footer whether the cursor or the selected row has one. */
  atValue: (at?: AtValue) => void
  withKey: (label: string, name: ActionName) => string
}
export const ValueActionsContext = createContext<ValueActions>({
  copy: async () => false,
  save: async () => false,
  atValue: () => {},
  withKey: (label) => label,
})

/** What the app says now, for a window over the page, which would hide it. */
export const NoticeContext = createContext<ReactNode>(undefined)

/** The name of a file for a value, from the type of its bytes. */
export const valueFile = ({ base64 }: LargeValue, request: string) =>
  suggestedResponseFilename(
    {
      headers: {
        "content-type":
          base64?.mime ?? (base64 ? "application/octet-stream" : "text/plain"),
      },
      bodyKind: base64 ? "binary" : "text",
    },
    `${request}-value`,
  )

/** The two buttons beside a long value, with the names of their actions. */
export const VALUE_BUTTONS = [
  ["copy", "response_value_copy", "Copy value", "Copied"],
  ["save", "response_value_save", "Save value", "Saved"],
] as const
