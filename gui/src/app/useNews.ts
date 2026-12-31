import { useEffect, useState } from "react"
import { call } from "../backend/noodle"
import type { Notice } from "./useWorkspace"

/** The last version whose news was opened or dismissed, or that was installed first. */
const SEEN = "noodle-news"

/** The post about this version, after an update of the app and until it was seen. */
export function useNews(version: string, say: (notice: Notice) => void) {
  const [isNew, setIsNew] = useState(false)
  useEffect(() => {
    const seen = localStorage.getItem(SEEN)
    if (!seen) localStorage.setItem(SEEN, version)
    else if (seen !== version)
      // Without a network or a post, the next start asks again.
      call("hasNews", undefined).then(setIsNew, () => {})
  }, [version])

  const dismiss = () => {
    localStorage.setItem(SEEN, version)
    setIsNew(false)
  }
  return {
    isNew,
    label: `See what's new in ${version}`,
    dismiss,
    open: () =>
      void call("openNews", undefined).then(dismiss, (error) =>
        say({ text: String(error), error: true }),
      ),
  }
}
