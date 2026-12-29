import { Check, Copy, Pencil, Plus, Search, Trash2 } from "lucide-react"
import { useRef, useState } from "react"
import { flushSync } from "react-dom"
import type { AppState } from "../app/useAppState"
import { call, type CookieTarget } from "../backend/noodle"
import { Setting, Switch } from "../components/controls"
import { Dialog } from "../components/Dialog"
import { Message } from "../components/Message"
import { useCopied } from "../components/useCopied"
import { BodyFilter, matchCount } from "../response/BodyFilter"
import { CookieDialog } from "./CookieDialog"
import { CookieRow } from "./CookieRow"
import {
  cookieDetails,
  cookieGroups,
  cookieKey,
  cookieProblem,
  storageReason,
  type JarCookie,
} from "./cookies"
import type { CookieJarState } from "./useCookieJar"

/** The open question or form. */
type Open =
  | { kind: "form"; cookie?: JarCookie }
  | { kind: "delete"; target: CookieTarget; count: number }
  | { kind: "reset" }

const countOf = (count: number) => `${count} cookie${count === 1 ? "" : "s"}`

/** The cookie jar of a collection. */
export function CookiesTab({
  app,
  jar: { saved, read },
}: {
  app: AppState
  jar: CookieJarState
}) {
  const { preferences, dir, withKey, collectionName } = app
  const { write, fail, changeCollection } = preferences
  const isOn = preferences.collection!.cookies?.enabled ?? true
  const isBroken = isOn && saved?.state === "unavailable"
  const cookies = (isOn && saved?.cookies) || []
  const [filter, setFilter] = useState<string>()
  const groups = cookieGroups(cookies, filter)
  const [open, setOpen] = useState<Open>()
  const [copied, setCopied] = useCopied<string>()
  const list = useRef<HTMLDivElement>(null)
  const rows = () => [
    ...list.current!.querySelectorAll<HTMLElement>(".cookie, .setting"),
  ]

  /** The place of the row that opened the dialog, and what the dialog changed. */
  const from = useRef<{ at: number; changed?: boolean; key?: string }>({
    at: -1,
  })
  const ask = (open: Open) => {
    const at = rows().findIndex((row) => row.contains(document.activeElement))
    from.current = { at }
    setOpen(open)
  }
  const changed = async (key?: string) => {
    from.current = { ...from.current, changed: true, key }
    // The change is saved, so the dialog must not offer it again.
    await read().catch(fail)
  }
  const close = () => {
    flushSync(() => setOpen(undefined))
    const { at, changed, key } = from.current
    if (!changed) return
    // The row may be gone, or have another name.
    const all = rows()
    const row = all.find(({ dataset }) => key && dataset.cookie === key)
    ;(row ?? (at < 0 ? undefined : all[Math.min(at, all.length - 1)]))?.focus()
  }
  const run = async (action: Promise<unknown>, failed: string) => {
    await action.catch((error: Error) => {
      throw new Error(cookieProblem(error.message, failed), { cause: error })
    })
    await changed()
  }
  const copy = (cookie: JarCookie) =>
    navigator.clipboard
      .writeText(`${cookie.name}=${cookie.value}`)
      .then(() => setCopied(cookieKey(cookie)), fail)

  return (
    <>
      <div className="scroll jar" tabIndex={-1} ref={list}>
        <div className="table">
          <Setting
            label="Cookie jar"
            help="Keep the cookies of responses, and send them again"
          >
            {(props) => (
              <Switch
                {...props}
                checked={isOn}
                onChange={(enabled) =>
                  write(() => changeCollection({ cookies: { enabled } })).catch(
                    fail,
                  )
                }
              />
            )}
          </Setting>
        </div>
        {isBroken && (
          <Message
            title="The cookies cannot be read"
            actions={
              <>
                <button className="btn" onClick={() => void read().catch(fail)}>
                  Try again
                </button>
                <button
                  className="btn risk"
                  onClick={() => ask({ kind: "reset" })}
                >
                  Back up and reset
                </button>
              </>
            }
          >
            {storageReason(saved.warnings[0] ?? "")} Until this is solved,
            requests are sent without the jar.
          </Message>
        )}
        {isOn && saved?.state === "plaintext-warning" && (
          <Message warning title="Saved without encryption">
            The system keychain is not available. Only your user can read the
            file.
          </Message>
        )}
        {groups.map(([domain, cookies]) => (
          <section key={domain} aria-label={domain}>
            <h3>
              {domain}
              <small>{cookies.length}</small>
              <button
                className="icon-button"
                data-action="cookie_delete"
                aria-label={`Delete the cookies of ${domain}`}
                title={withKey(
                  `Delete the cookies of ${domain}`,
                  "cookie_delete",
                )}
                onClick={() =>
                  ask({
                    kind: "delete",
                    target: { domain },
                    // Also those that the filter hides.
                    count: saved!.cookies.filter((it) => it.domain === domain)
                      .length,
                  })
                }
              >
                <Trash2 size={14} />
              </button>
            </h3>
            <ul>
              {cookies.map((cookie) => {
                const key = cookieKey(cookie)
                return (
                  <CookieRow
                    key={key}
                    data-cookie={key}
                    tabIndex={-1}
                    name={cookie.name}
                    value={cookie.value}
                    details={cookieDetails(cookie)}
                  >
                    <div className="actions">
                      <button
                        className="icon-button"
                        data-action="cookie_edit"
                        aria-label={`Edit ${cookie.name}`}
                        title={withKey("Edit", "cookie_edit")}
                        onClick={() => ask({ kind: "form", cookie })}
                      >
                        <Pencil size={14} />
                      </button>
                      <button
                        className="icon-button"
                        data-action="cookie_copy"
                        aria-label={
                          copied === key ? "Copied" : `Copy ${cookie.name}`
                        }
                        title={
                          copied === key
                            ? "Copied"
                            : withKey("Copy as name=value", "cookie_copy")
                        }
                        tabIndex={-1}
                        onClick={() => void copy(cookie)}
                      >
                        {copied === key ? (
                          <Check size={14} />
                        ) : (
                          <Copy size={14} />
                        )}
                      </button>
                      <button
                        className="icon-button"
                        data-action="cookie_delete_domain"
                        aria-label={`Delete ${cookie.name}`}
                        title={withKey("Delete", "cookie_delete_domain")}
                        tabIndex={-1}
                        onClick={() =>
                          ask({ kind: "delete", target: cookie, count: 1 })
                        }
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </CookieRow>
                )
              })}
            </ul>
          </section>
        ))}
        {!isOn ? (
          <p className="empty">
            The jar is off. Saved cookies stay, but requests do not use them.
          </p>
        ) : (
          saved &&
          !isBroken &&
          !cookies.length && (
            <p className="empty">
              No cookies yet. Responses add them, and you can add your own.
            </p>
          )
        )}
      </div>
      {isOn && saved && !isBroken && (
        <div className="toolbar" tabIndex={-1}>
          {!cookies.length ? null : filter !== undefined ? (
            <BodyFilter
              label="Filter cookies"
              Icon={Search}
              value={filter}
              onChange={setFilter}
              onLeave={() => (rows()[1] ?? rows()[0])!.focus()}
              onClose={() => {
                flushSync(() => setFilter(undefined))
                ;(rows()[1] ?? rows()[0])!.focus()
              }}
            >
              {filter.trim() &&
                matchCount(groups.flatMap(([, found]) => found).length)}
            </BodyFilter>
          ) : (
            <>
              <button
                className="icon-button"
                data-action="response_query"
                aria-label="Filter cookies"
                title={withKey("Filter cookies", "response_query")}
                tabIndex={-1}
                onClick={() => setFilter("")}
              >
                <Search size={14} />
              </button>
              {/* Not beside the filter, where it could seem to delete only the matches. */}
              <button
                className="icon-button"
                data-action="cookie_clear"
                aria-label="Clear the cookie jar"
                title={withKey("Clear the cookie jar", "cookie_clear")}
                tabIndex={-1}
                onClick={() =>
                  ask({ kind: "delete", target: "all", count: cookies.length })
                }
              >
                <Trash2 size={14} />
              </button>
            </>
          )}
          <button
            className="add-cookie"
            data-action="cookie_new"
            title={withKey("New cookie", "cookie_new")}
            onClick={() => ask({ kind: "form" })}
          >
            <Plus size={14} />
            New cookie
          </button>
        </div>
      )}
      {open?.kind === "form" && (
        <CookieDialog
          dir={dir}
          cookie={open.cookie}
          onSaved={changed}
          onClose={close}
        />
      )}
      {open?.kind === "delete" && (
        <DeleteCookies
          {...open}
          collection={collectionName}
          onClose={close}
          onConfirm={(target) =>
            run(
              call("removeCookies", { dir, target }),
              open.count === 1
                ? "The cookie was not deleted"
                : "The cookies were not deleted",
            )
          }
        />
      )}
      {open?.kind === "reset" && (
        <Dialog
          title="Reset the cookie jar?"
          confirm="Reset"
          danger
          onClose={close}
          onConfirm={() =>
            run(
              call("resetCookies", { dir }).then(({ backupPath }) => {
                if (backupPath)
                  app.setNotice({
                    text: `Backup saved to ${app.fromHome(backupPath)}`,
                  })
              }),
              "The jar was not reset",
            )
          }
        >
          <p>
            The file that cannot be read is kept as a backup, and an empty jar
            takes its place.
          </p>
        </Dialog>
      )}
    </>
  )
}

function DeleteCookies({
  target,
  count,
  collection,
  onConfirm,
  onClose,
}: {
  target: CookieTarget
  count: number
  collection: string
  onConfirm: (target: CookieTarget) => Promise<void>
  onClose: () => void
}) {
  const [title, text] =
    target === "all"
      ? [
          "Clear the cookie jar?",
          `This deletes ${count === 1 ? "the only cookie" : `all ${countOf(count)}`} of ${collection}.`,
        ]
      : "name" in target
        ? [
            `Delete ${target.name}?`,
            `It is removed from the cookies of ${target.domain}.`,
          ]
        : [
            `Delete the cookies of ${target.domain}?`,
            `This deletes ${countOf(count)}.`,
          ]
  return (
    <Dialog
      title={title!}
      confirm={target === "all" ? "Clear" : "Delete"}
      danger
      onClose={onClose}
      onConfirm={() => onConfirm(target)}
    >
      <p>{text}</p>
    </Dialog>
  )
}
