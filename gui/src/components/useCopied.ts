import { useEffect, useState } from "react"

/** How long a control says "Copied". */
const SHOWN_MS = 2000

/** What was copied last, for a short time. */
export function useCopied<T>() {
  const [last, setLast] = useState<{ what: T }>()
  useEffect(() => {
    if (!last) return
    const timer = setTimeout(() => setLast(undefined), SHOWN_MS)
    return () => clearTimeout(timer)
  }, [last])
  /** Copying the same again starts the time again. */
  const setCopied = (what?: T) =>
    setLast(what === undefined ? undefined : { what })
  return [last?.what, setCopied] as const
}
