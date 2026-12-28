import { X } from "lucide-react"
import { Fragment, useMemo, useState } from "react"
import type { ClientCertificateProfile } from "../../../src/schema"
import { call, type CertificateChange } from "../backend/noodle"
import { Setting, Switch } from "../components/controls"
import { Dialog } from "../components/Dialog"
import { PathInput } from "../editor/PathInput"
import { PathSetting } from "./fields"
import type { SettingsState } from "./useSettings"

const EMPTY = { host: "", certFile: "", keyFile: "" }
const LIST = new Intl.ListFormat("en")

/** What a certificate still needs before it can be sent. */
const missing = ({ host, certFile, keyFile }: typeof EMPTY) => [
  ...(host ? [] : ["a host"]),
  ...(certFile ? [] : ["a certificate"]),
  ...(keyFile ? [] : ["a private key"]),
]

/** `api.example.com:8443` as noodle stores it. */
function addressOf(text: string): CertificateChange {
  const [, host = "", port] = /^(.*?)(?::(\d+))?$/.exec(text.trim())!
  if (port && !(Number(port) > 0 && Number(port) < 65536))
    throw new Error("The port is a number from 1 to 65535")
  return { host, port: port ? Number(port) : null }
}

/** The certificates that the requests of a collection send, as rows like headers, and how they check others. */
export function CertificatesTab({
  settings,
  dir,
}: {
  settings: SettingsState
  dir: string
}) {
  const { field, write, drop, changeCollection } = settings
  const { tls } = settings.collection!
  const verify = tls?.verify ?? true
  const certificates = tls?.clientCertificates ?? []
  const [removing, setRemoving] = useState<{
    index: number
    shown: ClientCertificateProfile
    /** What it is by the time that it is removed. */
    now: () => ClientCertificateProfile | undefined
  }>()
  const run = (action: () => Promise<unknown>) =>
    void write(action).catch(settings.fail)

  const became = settings.changedCertificates
  // Not what happened before this list was read: one that looks like an older
  // one, such as after a change on disk, is another one.
  const since = useMemo(() => became.current.length, [settings.collection])
  const keyOf = (index: number, shown?: ClientCertificateProfile) =>
    // The history is that of every collection.
    `${dir}\n${index} ${JSON.stringify(shown)}`
  const latest = (index: number, shown?: ClientCertificateProfile) => {
    let now = shown
    for (const { from, to } of became.current.slice(since))
      if (from === keyOf(index, now)) now = to
    return now
  }
  const patch = async (
    index: number,
    shown: ClientCertificateProfile | undefined,
    change: CertificateChange,
    passphrase?: string,
  ) => {
    const now = latest(index, shown)
    // With its last text, it starts to work.
    const completes =
      missing(now ?? EMPTY).length > 0 &&
      !missing({ ...EMPTY, ...now, ...change }).length
    const saved = await call("changeCertificate", {
      dir,
      shown: now,
      place: index,
      change: completes ? { ...change, enabled: true } : change,
      passphrase,
    })
    if (saved) became.current.push({ from: keyOf(index, now), to: saved })
  }

  /** The last row has none yet. It stays, with the focus, when the first text is saved. */
  const row = (shown: ClientCertificateProfile | undefined, index: number) => {
    const saved = shown ?? EMPTY
    const text = (
      name: string,
      value: string,
      save: (text: string) => CertificateChange,
    ) =>
      field(`${dir}\ncertificate ${index} ${name}`, value, async (text) =>
        patch(index, shown, save(text)),
      )
    const address = text(
      "host",
      shown?.port ? `${saved.host}:${shown.port}` : saved.host,
      addressOf,
    )
    const certFile = text("certFile", saved.certFile, (text) => ({
      certFile: text.trim(),
    }))
    const keyFile = text("keyFile", saved.keyFile, (text) => ({
      keyFile: text.trim(),
    }))
    const passphrase = field(
      `${dir}\ncertificate ${index} passphrase`,
      "",
      (value) => patch(index, shown, {}, value),
    )
    const title = saved.host || "certificate"
    const needs = shown ? missing(shown) : []
    const problem =
      [address, certFile, keyFile, passphrase].find(({ error }) => error)
        ?.error ?? (needs.length ? `Needs ${LIST.format(needs)}` : undefined)
    const path = (label: string, value: typeof certFile) => (
      <div className="field" onBlur={value.onBlur}>
        <PathInput
          setting="file"
          label={label}
          placeholder={label}
          aria-invalid={!!value.error}
          value={value.value}
          onChange={value.change}
        />
      </div>
    )
    return (
      <Fragment key={index}>
        <div className={shown ? "kv" : "kv new"} tabIndex={-1}>
          <input
            type="checkbox"
            className="check"
            aria-label={`Use ${title}`}
            checked={needs.length > 0 || shown?.enabled !== false}
            disabled={!shown || needs.length > 0}
            onChange={({ target }) =>
              run(() => patch(index, shown, { enabled: target.checked }))
            }
          />
          <input
            className="field mono"
            aria-label="Host"
            aria-invalid={!!address.error}
            placeholder={shown ? "Host" : "Add host"}
            autoComplete="off"
            spellCheck={false}
            value={address.value}
            onChange={({ target }) => address.change(target.value)}
            onBlur={address.onBlur}
          />
          {path("Certificate", certFile)}
          {path("Private key", keyFile)}
          <div className="field mono">
            <input
              type="password"
              aria-label="Passphrase"
              title="It stays in the credential vault of the system"
              placeholder={
                shown?.secretId ? "••••••••" : shown ? "None" : "Passphrase"
              }
              autoComplete="off"
              value={passphrase.value}
              onChange={({ target }) => passphrase.change(target.value)}
              onBlur={passphrase.onBlur}
            />
            {shown?.secretId && (
              <button
                className="icon-button forget"
                aria-label="Remove the stored passphrase"
                title="Remove the stored passphrase"
                tabIndex={-1}
                onClick={({ currentTarget }) => {
                  // The button goes away.
                  currentTarget.closest<HTMLElement>(".kv")!.focus()
                  run(() => patch(index, shown, {}, ""))
                }}
              >
                <X size={14} />
              </button>
            )}
          </div>
          <button
            className="icon-button remove"
            aria-label={`Remove ${title}`}
            title="Remove"
            tabIndex={-1}
            disabled={!shown}
            onClick={() =>
              setRemoving({
                index,
                shown: shown!,
                now: () => latest(index, shown),
              })
            }
          >
            <X size={14} />
          </button>
        </div>
        {problem && (
          <p className="error" role="status">
            {problem}
          </p>
        )}
      </Fragment>
    )
  }

  return (
    <div className="scroll certificates">
      <div className="columns" aria-hidden>
        <span>Host</span>
        <span>Certificate</span>
        <span>Private key</span>
        <span>Passphrase</span>
      </div>
      {[...certificates, undefined].map(row)}
      <div className="below">
        <Setting
          label="Verify TLS certificates"
          help={
            verify
              ? "Refuse servers with an invalid certificate"
              : "Servers with an invalid certificate are accepted"
          }
          warn={!verify}
        >
          {(props) => (
            <Switch
              {...props}
              checked={verify}
              onChange={(verify) =>
                run(() => changeCollection({ tls: { verify } }))
              }
            />
          )}
        </Setting>
        <PathSetting
          label="CA bundle"
          help="Extra authorities to trust"
          placeholder="None"
          field={field(`${dir}\nca`, tls?.caBundle ?? "", (caBundle) =>
            changeCollection({ tls: { caBundle } }),
          )}
        />
      </div>
      {removing && (
        <Dialog
          title={`Remove the certificate for ${removing.shown.host || "no host"}?`}
          confirm="Remove"
          danger
          onClose={() => setRemoving(undefined)}
          onConfirm={async () => {
            await write(() =>
              call("changeCertificate", {
                dir,
                shown: removing.now(),
                place: removing.index,
                change: null,
              }),
            )
            // Their places in the list changed.
            drop(`${dir}\ncertificate `)
          }}
        >
          <p>Its files stay where they are. A stored passphrase is deleted.</p>
        </Dialog>
      )}
    </div>
  )
}
