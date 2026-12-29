import { SquareArrowOutUpRight } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { entryResultsStatus } from "../../../src/ui/timeline/formatTimeline"
import type { AppState } from "../app/useAppState"
import { Split } from "../app/Split"
import { call } from "../backend/noodle"
import { ErrorMessage, Message } from "../components/Message"
import { allRequests, folderPaths } from "../requests/tree"
import { EntryView, type EntryTab } from "../response/EntryView"
import { EntryStatus } from "../response/Status"
import { ChooseList } from "./ChooseList"
import { noMatchText, type RunRow } from "./runner"
import { RunList } from "./RunList"
import { RunnerBar } from "./RunnerBar"

/** One list: the requests to choose from, which becomes the result of the run. */
export function RunnerPane({ app }: { app: AppState }) {
  const { runner, collection } = app
  const { run, showsRun, open, openRow } = runner
  const row = run?.rows.find(({ key }) => key === open)
  const list = useRef<HTMLDivElement>(null)
  // The rows to choose from are gone, and so is the focus that one of them had.
  useEffect(() => {
    if (document.activeElement === document.body) list.current?.focus()
  }, [showsRun])
  return (
    <>
      <RunnerBar app={app} />
      {/* Always both, so that the list stays the same when a result opens. */}
      <Split
        layout="side-by-side"
        label="Resize the list and the result"
        start={41}
        full={showsRun && row ? null : "request"}
        onFull={(only) => only === "request" && openRow()}
      >
        <section
          className="pane"
          data-pane="request"
          aria-label="Requests of the run"
          tabIndex={-1}
        >
          <div className="scroll top" ref={list} tabIndex={-1}>
            {!collection ? (
              <p className="empty">Loading…</p>
            ) : showsRun ? (
              <RunList app={app} />
            ) : (
              <>
                <Problems app={app} />
                {runner.eligible.size ? (
                  <ChooseList app={app} />
                ) : (
                  <p className="empty">{noMatchText(runner.options)}</p>
                )}
              </>
            )}
          </div>
        </section>
        {showsRun && row ? (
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
  const { error } = runner
  const [first, ...others] = runBlockers
  // noodle names the owner of a script as "request: users/list".
  const [, kind, id = ""] =
    error?.match(/\b(request|folder): ([^\n]+?)(?= \(|: |\n|$)/) ?? []
  const request = allRequests(collection!.tree).find((it) => it.id === id)
  const owner =
    kind === "request" && request
      ? { name: request.name, open: () => select(id) }
      : kind === "folder" && folderPaths(collection!.tree).includes(id)
        ? { name: id, open: () => selectFolder(id) }
        : undefined
  return (
    <>
      {first && (
        <Message
          warning
          title="Save your changes before a run"
          actions={
            <button className="btn" onClick={first.open}>
              Open {first.name}
            </button>
          }
        >
          {others.length
            ? `${first.name} and ${others.length} more have unsaved changes.`
            : `${first.name} has unsaved changes.`}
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
    </>
  )
}

/** What one request of the run sent and got. */
function Details({ app, row }: { app: AppState; row: RunRow }) {
  const { dir, runner, requestIds, select, withKey } = app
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
  const checksFailed = !!entry && entryResultsStatus(entry) === "error"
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
          tab={tab ?? (checksFailed ? "Results" : "Response")}
          onTab={setTab}
          withKey={withKey}
          cutOff="This body was not kept whole. Send the request to see all of it."
          failure={entry.error?.message}
          status={
            <div className="status">
              <EntryStatus entry={entry} />
            </div>
          }
          buttons={
            requestIds.includes(id) && (
              <button
                type="button"
                className="icon-button to-request"
                aria-label="Open request"
                title="Open request  O"
                onClick={() => select(id)}
              >
                <SquareArrowOutUpRight size={14} />
              </button>
            )
          }
        />
      )}
    </section>
  )
}
