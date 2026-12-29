import { useEffect, useRef, useState } from "react"
import { call, startRun, type Collection } from "../backend/noodle"
import { allRequests } from "../requests/tree"
import {
  chosenIds,
  eligibleIds,
  NO_OPTIONS,
  takeStep,
  type Run,
  type RunOptions,
  type RunRow,
} from "./runner"

/** The runner of one collection, which stays until the window closes. */
interface Session {
  options: RunOptions
  /** The folder whose requests are checked, until another one is. */
  folder?: string
  run?: Run
  /** Whether the list shows the last run, or what to choose for the next. */
  showsRun: boolean
  /** The row whose details show. */
  open?: string
  /** Why the last run did not start. */
  error?: string
}

const NEW: Session = { options: NO_OPTIONS, showsRun: false }

/** How often the list changes during a run. */
const REPORT_MS = 100

/** Runs the saved requests of the collection. A run goes on while something else is open. */
export function useRunner({
  dir,
  collection,
  environment,
  onFinish,
}: {
  dir: string
  collection: Collection | null
  environment?: string
  /** The scripts may have changed what the app shows. */
  onFinish: () => void
}) {
  const [isOpen, setOpen] = useState(false)
  const [sessions, setSessions] = useState<Record<string, Session>>({})
  const session = sessions[dir] ?? NEW
  const { options, run } = session
  const update = (change: (session: Session) => Partial<Session>) =>
    setSessions((all) => {
      const before = all[dir] ?? NEW
      return { ...all, [dir]: { ...before, ...change(before) } }
    })

  const { dataPath } = options
  /** What noodle says about the data file, which it reads at once. */
  const [data, setData] = useState<{
    of: string
    rows?: number
    error?: string
  }>()
  const file = `${dir}\n${dataPath}`
  useEffect(() => {
    if (!dataPath || !isOpen) return
    let current = true
    call("runData", { dir, path: dataPath }).then(
      ({ rows }) => current && setData({ of: file, rows }),
      (error: Error) => current && setData({ of: file, error: error.message }),
    )
    return () => {
      current = false
    }
  }, [file, isOpen])
  const checked = dataPath && data?.of === file ? data : undefined

  const eligible = collection
    ? eligibleIds(collection, options)
    : new Set<string>()
  const ids = chosenIds(eligible, options)
  const isReady = ids.length > 0 && (!dataPath || !!checked?.rows)

  /** Two presses come before the next render. */
  const running = useRef(new Set<string>())
  async function start() {
    if (!isReady || running.current.has(dir)) return
    running.current.add(dir)
    const before = run
    let rows: RunRow[] = []
    let timer: ReturnType<typeof setTimeout> | undefined
    const show = () => {
      timer = undefined
      const now = rows
      update(({ run }) => ({
        run: run && { ...run, rows: now },
        // Before the first request, the scripts can still stop it.
        ...(now.some(({ state }) => state !== "waiting") && { showsRun: true }),
      }))
    }
    const { includeTags, excludeTags, failFast, delayMs } = options
    const { id, result } = startRun(
      {
        ...{ dir, environment, ids, includeTags, excludeTags },
        ...{ failFast, delayMs, dataPath: dataPath || undefined },
      },
      (step) => {
        rows = takeStep(rows, step)
        timer ??= setTimeout(show, REPORT_MS)
      },
    )
    update(() => ({
      run: { id, environment, rows, running: true },
      open: undefined,
      error: undefined,
    }))
    const failed = (error: string) =>
      update(() => ({ run: before, showsRun: false, error }))
    try {
      const outcome = await result
      if ("failure" in outcome) failed(outcome.failure!)
      else
        update(() => ({
          run: { id, environment, rows, running: false, result: outcome },
          showsRun: true,
        }))
    } catch (error) {
      failed((error as Error).message)
    } finally {
      clearTimeout(timer)
      running.current.delete(dir)
      onFinish()
    }
  }
  function stop() {
    if (!run?.running || run.stopping) return
    update(({ run }) => ({ run: run && { ...run, stopping: true } }))
    void call("cancel", { id: run.id })
  }

  return {
    isOpen,
    /** Shows the last run, or the requests to choose from, which can be those of a folder. */
    show: (folder?: string) => {
      setOpen(true)
      update((session) => {
        if (session.run?.running) return { showsRun: true }
        if (folder === undefined && session.run) return { showsRun: true }
        if (folder === undefined && session.folder === undefined) return {}
        const chosen =
          folder === undefined
            ? null
            : allRequests(collection?.tree ?? [])
                .map(({ id }) => id)
                .filter((id) => id.startsWith(`${folder}/`))
        return {
          options: { ...session.options, chosen },
          folder,
          showsRun: false,
          error: undefined,
        }
      })
    },
    close: () => setOpen(false),
    ...session,
    running: !!run?.running,
    change: (change: Partial<RunOptions>) =>
      update(({ options, folder }) => ({
        options: { ...options, ...change },
        folder: change.chosen ? undefined : folder,
        error: undefined,
      })),
    eligible,
    ids,
    data: checked,
    isReady,
    start: () => void start(),
    stop,
    openRow: (open?: string) => update(() => ({ open })),
    /** Back to the requests to choose from. */
    choose: () => update(() => ({ showsRun: false, open: undefined })),
  }
}

export type Runner = ReturnType<typeof useRunner>
