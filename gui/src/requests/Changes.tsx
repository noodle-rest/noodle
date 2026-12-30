import { useEffect, useMemo, useState } from "react"
import type { Request } from "../../../src/schema"
import { call } from "../backend/noodle"
import { Diff } from "../components/Diff"
import { diffRows } from "../components/diffRows"
import { ErrorMessage } from "../components/Message"

/** What the file of a request has that the last commit does not. */
export function Changes({
  dir,
  request,
}: {
  dir: string
  /** As it is saved, which changes with each save. */
  request: Request
}) {
  const [found, setFound] = useState<
    { before: string | null; after: string } | { error: string }
  >()
  useEffect(() => {
    let current = true
    const read = () =>
      call("gitVersions", { dir, id: request.id }).then(
        (versions) => current && setFound(versions),
        (error: Error) => current && setFound({ error: error.message }),
      )
    void read()
    // A commit is made in another window.
    window.addEventListener("focus", read)
    return () => {
      current = false
      window.removeEventListener("focus", read)
    }
  }, [dir, request])
  const rows = useMemo(
    () =>
      found && "after" in found
        ? diffRows(found.before ?? "", found.after).rows
        : [],
    [found],
  )
  return (
    <div className="scroll changes" tabIndex={-1}>
      {!found ? null : "error" in found ? (
        <ErrorMessage text={found.error} />
      ) : rows.some((row) => row.kind === "minus" || row.kind === "plus") ? (
        <Diff rows={rows} />
      ) : (
        <p className="empty">Nothing changed since the last commit.</p>
      )}
    </div>
  )
}
