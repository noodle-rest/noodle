import type { SendResult } from "../backend/noodle"
import { cookiesText } from "./Cookies"
import { pairs, tableText } from "./HeaderTable"
import { networkText } from "./Network"
import type { ResponseTab } from "./ResponsePane"
import { nothingRan, resultGroups, resultsText } from "./Results"

/** What a tab shows, as text to copy. */
export interface TabText {
  what: string
  text: () => string
}

/**
 * Nothing for an empty tab, for the body, which has buttons of its own, and for
 * the timeline, whose entries have theirs.
 */
export function tabText(
  tab: ResponseTab,
  response: SendResult["response"],
  result: Partial<SendResult> | undefined,
): TabText | undefined {
  switch (tab) {
    case "Headers": {
      if (!response) return
      const { headers, sentHeaders = {} } = response
      const groups = [
        { title: "Received", headers: pairs(headers) },
        { title: "Sent", headers: pairs(sentHeaders) },
      ]
      if (!groups.some((group) => group.headers.length)) return
      return { what: "headers", text: () => tableText(groups) }
    }
    case "Network":
      if (!result?.network?.length) return
      return { what: "network details", text: () => networkText(result) }
    case "Cookies":
      if (!response?.cookies?.length && !response?.sentCookies?.length) return
      return { what: "cookies", text: () => cookiesText(response) }
    case "Results": {
      const groups = resultGroups(result?.execution)
      if (nothingRan(groups)) return
      return { what: "results", text: () => resultsText(groups) }
    }
  }
}
