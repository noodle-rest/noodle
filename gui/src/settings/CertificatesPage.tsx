import { Plus, X } from "lucide-react"
import { useRef, useState } from "react"
import type { ClientCertificateProfile } from "../../../src/schema"
import { call } from "../backend/noodle"
import { Setting, Switch } from "../components/controls"
import { Dialog } from "../components/Dialog"
import { PathSetting, SettingsPane, TextSetting } from "./fields"
import type { SettingsState } from "./useSettings"

const EMPTY: ClientCertificateProfile = {
  host: "",
  certFile: "",
  keyFile: "",
  enabled: false,
}

/** How the requests of a collection check certificates, and which ones they send. */
export function CertificatesPage({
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
  // The place of a new one, which cannot be saved while it is empty. It keeps its
  // row, and so the focus, until the saved one takes that place.
  const [adding, setAdding] = useState<number>()
  const isAdding = adding === certificates.length
  const [removing, setRemoving] = useState<ClientCertificateProfile>()
  const run = (action: () => Promise<unknown>) =>
    void write(action).catch((error: Error) => settings.fail(error))
  // What each one became, for a change that waited while another was saved.
  const became = useRef(new Map<string, ClientCertificateProfile>())
  const latest = (shown: ClientCertificateProfile) => {
    let now = shown
    for (let next; (next = became.current.get(JSON.stringify(now)));) now = next
    return now
  }
  const patch = async (
    shown: ClientCertificateProfile,
    change: Partial<Omit<ClientCertificateProfile, "secretId">>,
    passphrase?: string,
  ) => {
    const now = latest(shown)
    const saved = await call("changeCertificate", {
      dir,
      shown: now === EMPTY ? undefined : now,
      change,
      passphrase,
    })
    if (!saved || JSON.stringify(saved) === JSON.stringify(now)) return
    became.current.delete(JSON.stringify(saved)) // It is not an older one again.
    became.current.set(JSON.stringify(now), saved)
  }

  const certificate = (saved: ClientCertificateProfile, index: number) => {
    const isNew = index === certificates.length
    const key = (name: string) => `${dir}\ncertificate ${index} ${name}`
    const text = (name: "host" | "certFile" | "keyFile") =>
      field(key(name), saved[name], (text) =>
        patch(saved, { [name]: text.trim() }),
      )
    const isComplete = !!(saved.host && saved.certFile && saved.keyFile)
    const title = saved.host || "New certificate"
    return (
      <section key={index} aria-label={title}>
        <Setting
          label={title}
          help={
            !isComplete
              ? "Needs a host, a certificate, and a key"
              : saved.enabled === false
                ? "Turn it on to send it to this host"
                : "Sent to this host"
          }
        >
          {(props) => (
            <div className="actions">
              <Switch
                {...props}
                checked={isComplete && saved.enabled !== false}
                disabled={!isComplete}
                onChange={(enabled) => run(() => patch(saved, { enabled }))}
              />
              <button
                className="icon-button remove"
                aria-label={`Remove ${title}`}
                title="Remove"
                onClick={() => {
                  if (!isNew) return setRemoving(saved)
                  drop(key(""))
                  setAdding(undefined)
                }}
              >
                <X size={14} />
              </button>
            </div>
          )}
        </Setting>
        <TextSetting
          label="Host"
          placeholder="api.example.com"
          field={text("host")}
        />
        <TextSetting
          label="Port"
          placeholder="443"
          inputMode="numeric"
          field={field(key("port"), String(saved.port ?? ""), async (text) => {
            const port = Number(text)
            if (
              text.trim() &&
              !(/^\d+$/.test(text) && port > 0 && port < 65536)
            )
              throw new Error("Enter a number from 1 to 65535")
            return patch(saved, { port: port || undefined })
          })}
        />
        <PathSetting
          label="Certificate chain"
          placeholder="@/certificates/client.pem"
          field={text("certFile")}
        />
        <PathSetting
          label="Private key"
          placeholder="@/certificates/client.key"
          field={text("keyFile")}
        />
        <TextSetting
          type="password"
          label="Passphrase"
          help="Of the private key; it stays in the credential vault of the system"
          placeholder={saved.secretId ? "••••••••" : "Optional"}
          disabled={isNew}
          field={field(key("passphrase"), "", (value) =>
            patch(saved, {}, value),
          )}
          remove={
            saved.secretId && (
              <button
                className="icon-button remove"
                aria-label="Remove the stored passphrase"
                title="Remove the stored passphrase"
                tabIndex={-1}
                onClick={() => run(() => patch(saved, {}, ""))}
              >
                <X size={14} />
              </button>
            )
          }
        />
      </section>
    )
  }

  return (
    <SettingsPane label="Certificates">
      <div className="settings table">
        <Setting
          label="Verify TLS certificates"
          help={
            verify
              ? "The certificates of the servers are verified"
              : "The certificates of the servers are not verified"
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
          help="Trusted certificates; a relative path starts in the collection"
          placeholder="@/certificates/ca.pem"
          field={field(`${dir}\nca`, tls?.caBundle ?? "", (caBundle) =>
            changeCollection({ tls: { caBundle } }),
          )}
        />
        {[...certificates, ...(isAdding ? [EMPTY] : [])].map(certificate)}
        <Setting
          label="Client certificates"
          help="Identify you to a host that asks for one"
        >
          {(props) => (
            <button
              {...props}
              className="btn"
              aria-label="Add a client certificate"
              disabled={isAdding}
              onClick={() => {
                became.current.delete(JSON.stringify(EMPTY))
                setAdding(certificates.length)
              }}
            >
              <Plus size={14} />
              Add
            </button>
          )}
        </Setting>
      </div>
      {removing && (
        <Dialog
          title={`Remove the certificate for ${removing.host || "no host"}?`}
          confirm="Remove"
          danger
          onClose={() => setRemoving(undefined)}
          onConfirm={async () => {
            await write(() =>
              call("changeCertificate", {
                dir,
                shown: latest(removing),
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
    </SettingsPane>
  )
}
