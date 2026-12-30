import { useEffect, useMemo, useRef, useState } from "react"
import { call, startRun, type Collection } from "../backend/noodle"
import {
  filterOf,
  NO_OPTIONS,
  runItems,
  takeStep,
  type Run,
  type RunOptions,
  type RunRow,
} from "./runner"

export const RUNNER_TABS = ["Requests", "Results", "Options"] as const
export type RunnerTab = (typeof RUNNER_TABS)[number]

/** The runner of one collection, which stays until the window closes. */
interface Session {
  options: RunOptions
  tab: RunnerTab
  run?: Run
  /** Whether the results are only those that failed. */
  onlyFailed: boolean
  /** The row whose details show. */
  open?: string
  /** Why the last run did not start. */
  error?: string
}

const NEW: Session = {
  options: NO_OPTIONS,
  tab: "Requests",
  onlyFailed: false,
}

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

  /** Every request, in the order of a run. */
  const items = useMemo(
    () => (collection ? runItems(collection) : []),
    [collection],
  )
  const matches = useMemo(
    () => filterOf(options.filter, items),
    [options.filter, items],
  )
  /** Those that the filter leaves to choose from; setup and teardown always run. */
  const free = items.filter((item) => !item.hook && matches(item))
  const { chosen } = options
  const ids = free
    .map(({ id }) => id)
    .filter((id) => !chosen || chosen.includes(id))
  /** With setup and teardown, unless nothing else runs. */
  const count = ids.length && ids.length + items.filter((it) => it.hook).length
  const isReady = ids.length > 0 && (!dataPath || !!checked?.rows)

  /** After a move, what was checked stays checked, and the folder of the filter chosen. */
  const moved = (follow: (id: string) => string) =>
    update(({ options }) => ({
      options: {
        ...options,
        filter: options.filter.endsWith("/")
          ? follow(options.filter)
          : options.filter,
        chosen: options.chosen?.map(follow) ?? null,
      },
    }))

  /** Two presses come before the next render. */
  const running = useRef(new Set<string>())
  async function start() {
    if (!isReady || running.current.has(dir)) return
    running.current.add(dir)
    const before = run
    let rows: RunRow[] = []
    let timer: ReturnType<typeof setTimeout> | undefined
    /** Opens the results only once, because another tab can be open since. */
    let isShown = false
    const showResults = () => {
      if (isShown) return {}
      isShown = true
      return { tab: "Results" as const }
    }
    const show = () => {
      timer = undefined
      const now = rows
      // Before the first request, the scripts can still stop it.
      const tab = now.some(({ state }) => state !== "waiting") && showResults()
      update(({ run }) => ({ run: run && { ...run, rows: now }, ...tab }))
    }
    const { failFast, delayMs } = options
    const { id, result } = startRun(
      {
        ...{ dir, environment, ids },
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
      onlyFailed: false,
      error: undefined,
    }))
    const failed = (error: string) => update(() => ({ run: before, error }))
    try {
      const outcome = await result
      if ("failure" in outcome) failed(outcome.failure!)
      else {
        const run = { id, environment, rows, running: false, result: outcome }
        const tab = showResults()
        update(() => ({ run, ...tab }))
      }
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
    moved,
    isOpen,
    /** Opens it as it was, or with the requests of a folder. */
    show: (folder?: string) => {
      setOpen(true)
      if (folder === undefined) return
      const inside = `${folder}/`
      update(({ options, run }) => ({
        options: {
          ...options,
          filter: inside,
          chosen: options.chosen && [
            ...options.chosen.filter((id) => !id.startsWith(inside)),
            ...items.map(({ id }) => id).filter((id) => id.startsWith(inside)),
          ],
        },
        tab: run?.running ? "Results" : "Requests",
        error: undefined,
      }))
    },
    close: () => setOpen(false),
    ...session,
    running: !!run?.running,
    change: (change: Partial<RunOptions>) =>
      update(({ options }) => ({
        options: { ...options, ...change },
        error: undefined,
      })),
    items,
    matches,
    free,
    ids,
    count,
    data: checked,
    isReady,
    start: () => void start(),
    stop,
    openRow: (open?: string) => update(() => ({ open })),
    openTab: (tab: RunnerTab) => update(() => ({ tab })),
    showOnly: (onlyFailed: boolean) => update(() => ({ onlyFailed })),
  }
}

export type Runner = ReturnType<typeof useRunner>
