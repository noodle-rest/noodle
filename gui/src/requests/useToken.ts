import { useEffect, useRef, useState } from "react"
import {
  call,
  fetchToken,
  type TokenParams,
  type TokenStatus,
} from "../backend/noodle"
import { useCopied } from "../components/useCopied"

/** The steps with the OAuth 2 token of what is open, and what is known of it. */
export type Token = ReturnType<typeof useToken>

/** What the provider answered, without the words around it. */
const reason = (message: string) =>
  message.replace(
    /^OAuth 2 token endpoint returned HTTP \d+: /,
    "The provider refused: ",
  )

/**
 * `owner` has the auth of what is open, or nothing when it is not OAuth 2.
 * `isShown` is whether its tab is open, and `sent` changes after each send, which
 * can get a token too.
 */
export function useToken(
  owner: TokenParams | undefined,
  isShown: boolean,
  sent: unknown,
  copyLater: (text: Promise<string>) => Promise<void>,
  report: (action: Promise<unknown>) => void,
) {
  /** Stays the same while its auth is edited. */
  const place = owner && `${owner.dir}\n${owner.id}\n${owner.environment ?? ""}`
  /** The place whose tab is open now, also for a call that ends later. */
  const shown = useRef<string>(undefined)
  shown.current = isShown ? place : undefined
  const [found, setFound] = useState<{ place: string; status?: TokenStatus }>()
  const [failed, setFailed] = useState<{ place: string; text: string }>()
  /** The running call of each place. */
  const [fetching, setFetching] = useState<Record<string, number>>({})
  const [copied, setCopied] = useCopied<string>()
  const [changes, setChanges] = useState(0)
  const cancelled = useRef<number>(undefined)

  const auth = owner && JSON.stringify(owner)
  /** The auth now, also for a call that ends later. */
  const latest = useRef(auth)
  latest.current = auth
  const key = isShown ? auth : undefined
  useEffect(() => {
    if (!key) return
    let current = true
    const timer = setTimeout(async () => {
      // Without a value for a variable, there is no token either.
      const status = await call("tokenStatus", owner!).catch(() => undefined)
      if (current) setFound({ place: place!, status })
    }, 150)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [key, sent, changes])
  // What was refused is that of the auth before the change.
  useEffect(() => setFailed(undefined), [key])

  const change = async (action: Promise<unknown>) => {
    setFailed(undefined)
    await action
    setChanges((count) => count + 1)
  }
  const running = place === undefined ? undefined : fetching[place]
  return {
    known: !!place && found?.place === place,
    status: found?.place === place ? found?.status : undefined,
    fetching: running !== undefined,
    error: failed?.place === place ? failed?.text : undefined,
    copied: !!place && copied === place,
    async get() {
      if (!owner || running !== undefined) return
      const { id, result } = fetchToken(owner)
      setFetching((all) => ({ ...all, [place!]: id }))
      try {
        await change(result)
      } catch (error) {
        if (cancelled.current === id) return
        const text = reason((error as Error).message)
        if (shown.current !== place) report(Promise.reject(new Error(text)))
        // Of the auth before a change, it says nothing about the one now.
        else if (latest.current === auth) setFailed({ place: place!, text })
      } finally {
        setFetching(({ [place!]: _, ...others }) => others)
      }
    },
    cancel() {
      if (running === undefined) return
      cancelled.current = running
      report(call("cancel", { id: running }))
    },
    copy: () =>
      owner &&
      report(
        copyLater(call("revealToken", owner)).then(() => setCopied(place)),
      ),
    clear: () => owner && report(change(call("clearToken", owner))),
  }
}
