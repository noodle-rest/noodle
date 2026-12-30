import { useEffect, useState } from "react"
import type { GitChange } from "../../../src/git"
import { call } from "../backend/noodle"

/** What noodle knows about each request, by its ID, or nothing while it is not asked for. */
function useOfEach<T>(
  read: false | (() => Promise<Record<string, T>>),
  dir: string,
  /** It is read again when this is another object. */
  source: unknown,
): Record<string, T> | undefined {
  const [found, setFound] = useState<{ dir: string; of: Record<string, T> }>()
  const isOn = !!read
  useEffect(() => {
    if (!read) return setFound(undefined)
    let current = true
    // The list works without them.
    read().then(
      (of) =>
        current &&
        // Without a prototype, in which a request named "constructor" finds something.
        setFound({ dir, of: Object.assign(Object.create(null), of) }),
      () => {},
    )
    return () => {
      current = false
    }
  }, [isOn, dir, source])
  return found?.dir === dir ? found.of : undefined
}

/** What the list shows after the names, when the settings ask for it. */
export function useMarks({
  dir,
  ids,
  loaded,
  status,
  git,
}: {
  dir: string
  ids: string[]
  /** What was read last from the files, which changes after each save and send. */
  loaded: unknown
  status: boolean
  git: boolean
}) {
  const isReady = !!loaded
  return {
    statuses: useOfEach<number>(
      status && isReady && (() => call("lastStatuses", { dir, ids })),
      dir,
      loaded,
    ),
    changes: useOfEach<GitChange>(
      git && isReady && (() => call("gitChanges", { dir })),
      dir,
      loaded,
    ),
  }
}
