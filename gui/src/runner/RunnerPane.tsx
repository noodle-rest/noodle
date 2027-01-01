import { SquareArrowOutUpRight } from "lucide-react"
import { useEffect, useMemo, useRef, useState } from "react"
import { entryResultsStatus } from "../../../src/ui/timeline/formatTimeline"
import type { AppState } from "../app/useAppState"
import { Split } from "../app/Split"
import { call } from "../backend/noodle"
import { ErrorMessage, Message } from "../components/Message"
import { Filled, Tabs } from "../components/Tabs"
import { allRequests, folderPaths } from "../requests/tree"
import { EntryView, type EntryTab } from "../response/EntryView"
import { entryResults, failuresOf } from "../response/Results"
import { EntryStatus } from "../response/Status"
import { ChooseList } from "./ChooseList"
import { OptionsTab } from "./OptionsTab"
import type { RunRow } from "./runner"
import { RunList } from "./RunList"
import { RunnerBar } from "./RunnerBar"
import { RUNNER_TABS, type RunnerTab } from "./useRunner"

const JUMPS: Record<RunnerTab, string> = {
  Requests: "m",
  Options: "t",
  Results: "i",
}

/** What to run, how, and what came of it, as the tabs of a request. */
export function RunnerPane({ app }: { app: AppState }) {
  const { runner, collection } = app
  const { run, tab, open, openRow, options } = runner
  const inResults = tab === "Results"
  const row = inResults && run?.rows.find(({ key }) => key === open)
  const failed = run?.rows.filter(({ state }) => state === "failed").length
  const list = useRef<HTMLDivElement>(null)
  // The rows to choose from are gone, and so is the focus that one of them had.
  useEffect(() => {
    if (document.activeElement === document.body) list.current?.focus()
  }, [tab])
  return (
    <>
      <RunnerBar app={app} />
      {/* Always both, so that the list stays the same when a result opens. */}
      <Split
        layout="side-by-side"
        label="Resize the list and the result"
        start={42}
        full={row ? null : "request"}
        onFull={(only) => only === "request" && openRow()}
      >
        <section
          className="pane"
          data-pane="request"
          aria-label="Runner"
          tabIndex={-1}
        >
          <Tabs
            tabs={RUNNER_TABS}
            jumps={JUMPS}
            value={tab}
            onChange={runner.openTab}
            badges={{
              Options: !!(
                options.dataPath ||
                options.delayMs ||
                options.failFast
              ) && <Filled />,
              Results: !!failed && <span className="s5">{failed}</span>,
            }}
          />
          <Problems app={app} />
          {tab === "Options" ? (
            <OptionsTab runner={runner} />
          ) : (
            <div className="scroll runs" ref={list} tabIndex={-1}>
              {!collection ? (
                <p className="empty">Loading…</p>
              ) : inResults ? (
                <RunList app={app} />
              ) : (
                <ChooseList app={app} />
              )}
            </div>
          )}
        </section>
        {row ? (
          <Details app={app} row={row} />
        ) : (
          <section className="pane" data-pane="response" inert />
        )}
      </Split>
    </>
  )
}

/** What has to be solved before a run, or why the last one did not start. */
function Problems({ app }: { app: AppState }) {
  const { runBlockers, runner, collection, select, selectFolder } = app
  const { error, data, tab, running, openTab } = runner
  const [first, ...others] = runBlockers
  const broken = others.filter((it) => it.broken).length
  // noodle names the owner of a script as "request: users/list".
  const [, kind, id = ""] =
    error?.match(/\b(request|folder): ([^\n]+?)(?= \(|: |\n|$)/) ?? []
  const request = allRequests(collection?.tree ?? []).find((it) => it.id === id)
  const owner =
    kind === "request" && request
      ? { name: request.name, open: () => select(id) }
      : kind === "folder" && folderPaths(collection?.tree ?? []).includes(id)
        ? { name: id, open: () => selectFolder(id) }
        : undefined
  const dataError = tab !== "Options" && data?.error
  if (!collection || running || !(first || error || dataError)) return null
  return (
    <div className="problem">
      {first && (
        <Message
          warning
          title={
            first.broken
              ? "Fix the files with a problem before a run"
              : "Save your changes before a run"
          }
          actions={
            <button className="btn" onClick={first.open}>
              Open {first.name}
            </button>
          }
        >
          {first.broken
            ? `Noodle cannot read ${first.name}${broken ? ` and ${broken} more` : ""}.`
            : others.length
              ? `There are unsaved changes in ${first.name} and ${others.length} more.`
              : `There are unsaved changes in ${first.name}.`}
        </Message>
      )}
      {error && (
        <Message
          title="The run did not start"
          actions={
            owner && (
              <button className="btn" onClick={owner.open}>
                Open {owner.name}
              </button>
            )
          }
        >
          {error}
        </Message>
      )}
      {dataError && (
        <Message
          title="The data file cannot be used"
          actions={
            <button className="btn" onClick={() => openTab("Options")}>
              Open options
            </button>
          }
        >
          {dataError}
        </Message>
      )}
    </div>
  )
}

/** What one request of the run sent and got. */
function Details({ app, row }: { app: AppState; row: RunRow }) {
  const { dir, runner, requestIds, select, withKey, setFailures } = app
  const { id, iteration, key } = row
  const run = runner.run!.id
  const [loaded, setLoaded] = useState<{
    of: string
    entry?: Awaited<ReturnType<typeof read>>
    error?: string
  }>()
  /** The chosen tab, which stays from one row to the next. */
  const [tab, setTab] = useState<EntryTab>()
  const read = () => call("runEntry", { dir, id, iteration })
  useEffect(() => {
    let current = true
    const of = `${run} ${key}`
    read().then(
      (entry) => current && setLoaded({ of, entry }),
      (error: Error) => current && setLoaded({ of, error: error.message }),
    )
    return () => {
      current = false
    }
  }, [dir, run, key])
  // The one before stays for the moment until this one is here.
  const { entry, error, of } = loaded ?? {}
  const omitted = entry?.resultsOmitted
  const checksFailed =
    !!entry &&
    (entryResultsStatus(entry) === "error" ||
      !!(omitted && entry.response && entry.error))
  const shownTab = tab ?? (checksFailed ? "Results" : "Response")
  const inResults = shownTab === "Results" && !omitted
  const failures = useMemo(
    () =>
      entry && inResults
        ? failuresOf(entryResults(entry)).map((failure) => ({
            ...failure,
            request: entry.request.id,
          }))
        : [],
    [entry, inResults],
  )
  useEffect(() => {
    setFailures(failures)
    return () => setFailures([])
  }, [failures])
  return (
    <section
      className="pane run-details"
      data-pane="response"
      aria-label="Result"
      tabIndex={-1}
    >
      {error && <ErrorMessage text={error} />}
      {entry && (
        <EntryView
          key={of}
          dir={dir}
          id={entry.request.id}
          entry={entry}
          tab={shownTab}
          placeOf={(origin) => app.placeOf(entry.request.id, origin)}
          onTab={setTab}
          withKey={withKey}
          cutOff="This body was not kept whole. Send the request to see all of it."
          failure={entry.error?.message}
          resultsOmitted={omitted}
          buttons={
            <>
              <div className="status">
                <EntryStatus entry={entry} />
              </div>
              {/* Of what shows, which can still be the one before. */}
              {requestIds.includes(entry.request.id) && (
                <button
                  type="button"
                  className="icon-button to-request"
                  aria-label="Open request"
                  title={
                    app.failures.length ? "Open request" : "Open request  O"
                  }
                  onClick={() => select(entry.request.id)}
                >
                  <SquareArrowOutUpRight size={14} />
                </button>
              )}
            </>
          }
        />
      )}
    </section>
  )
}
