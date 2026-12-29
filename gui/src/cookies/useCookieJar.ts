import { useEffect, useRef, useState } from "react"
import { call, type CookieJar } from "../backend/noodle"
import type { SettingsState } from "../settings/useSettings"

/** The saved cookies of the open collection, read again with its settings and when a request ends. */
export function useCookieJar(
  dir: string,
  settings: SettingsState,
  /** How many requests are on their way. */
  sending: number,
) {
  const [saved, setSaved] = useState<CookieJar & { dir: string }>()
  /** The last read; an older one may answer later. */
  const reading = useRef({})
  const read = async () => {
    const own = (reading.current = {})
    const jar = await call("cookies", { dir })
    if (reading.current === own) setSaved({ ...jar, dir })
  }
  const { collection } = settings
  useEffect(() => {
    if (collection) read().catch(settings.fail)
  }, [collection, sending])
  // Never those of the collection before.
  return { saved: saved?.dir === dir ? saved : undefined, read }
}

export type CookieJarState = ReturnType<typeof useCookieJar>
