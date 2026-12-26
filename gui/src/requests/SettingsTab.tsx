import type { Request } from "../../../src/schema"
import { Choice, Setting, Switch, TagsField } from "../components/controls"
import type { Edit } from "./RequestPane"

const wholeNumber = (text: string) => Math.max(0, Math.floor(Number(text) || 0))

export function SettingsTab({
  request,
  edit,
  collectionTlsVerify,
}: {
  request: Request
  edit: Edit
  collectionTlsVerify: boolean
}) {
  const verify = request.tls?.verify
  const tls = verify === undefined ? "inherit" : verify ? "on" : "off"
  const follow = request.followRedirects ?? true
  return (
    <div className="settings">
      <section className="group">
        <h3>Connection</h3>
        <Setting
          field="timeout"
          label="Timeout"
          help="0 waits without a limit."
        >
          {(field) => (
            <div className="field number">
              <input
                {...field}
                type="number"
                min={0}
                value={request.timeout}
                onChange={(event) =>
                  edit({ timeout: wholeNumber(event.target.value) })
                }
              />
              <span>ms</span>
            </div>
          )}
        </Setting>
        <Setting
          field="tls"
          label="TLS verification"
          help={
            tls === "inherit"
              ? `${collectionTlsVerify ? "On" : "Off"} in the collection settings.`
              : tls === "on"
                ? "Certificates are checked."
                : "Certificates are not checked."
          }
          warn={!(verify ?? collectionTlsVerify)}
        >
          {(field) => (
            <Choice
              {...field}
              options={[
                { id: "inherit", label: "Inherit" },
                { id: "on", label: "On" },
                { id: "off", label: "Off" },
              ]}
              value={tls}
              onChange={(next) =>
                edit({
                  tls:
                    next === "inherit" ? undefined : { verify: next === "on" },
                })
              }
            />
          )}
        </Setting>
        <Setting field="sendCookies" label="Send cookies">
          {(field) => (
            <Switch
              {...field}
              checked={request.sendCookies ?? true}
              onChange={(on) => edit({ sendCookies: on ? undefined : false })}
            />
          )}
        </Setting>
      </section>
      <section className="group">
        <h3>Redirects</h3>
        <Setting field="followRedirects" label="Follow redirects">
          {(field) => (
            <Switch
              {...field}
              checked={follow}
              onChange={(on) => edit({ followRedirects: on })}
            />
          )}
        </Setting>
        <Setting field="maxRedirects" label="Max redirects" off={!follow}>
          {(field) => (
            <div className="field number">
              <input
                {...field}
                type="number"
                min={0}
                disabled={!follow}
                value={request.maxRedirects ?? 5}
                onChange={(event) =>
                  edit({ maxRedirects: wholeNumber(event.target.value) })
                }
              />
            </div>
          )}
        </Setting>
      </section>
      <section className="group">
        <h3>Details</h3>
        <Setting wide field="tags" label="Tags">
          {({ id }) => (
            <TagsField
              id={id}
              tags={request.tags ?? []}
              onChange={(tags) =>
                edit({ tags: tags.length ? tags : undefined })
              }
            />
          )}
        </Setting>
        <Setting wide field="description" label="Description">
          {(field) => (
            <textarea
              {...field}
              className="field"
              placeholder="Markdown"
              value={request.description ?? ""}
              onChange={(event) =>
                edit({ description: event.target.value || undefined })
              }
            />
          )}
        </Setting>
      </section>
    </div>
  )
}
