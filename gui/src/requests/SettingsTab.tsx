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
    <div className="settings table">
      <Setting field="description" label="Description">
        {(field) => (
          <textarea
            {...field}
            className="field"
            placeholder="Add description (Markdown)"
            value={request.description ?? ""}
            onChange={(event) =>
              edit({ description: event.target.value || undefined })
            }
          />
        )}
      </Setting>
      <Setting
        field="tags"
        label="Tags"
        help="Group requests to run them together"
      >
        {({ id }) => (
          <TagsField
            id={id}
            tags={request.tags ?? []}
            onChange={(tags) => edit({ tags: tags.length ? tags : undefined })}
          />
        )}
      </Setting>
      <Setting
        field="timeout"
        label="Timeout"
        help="Maximum time before the request is aborted"
      >
        {(field) => (
          // A label, so that a click beside the number edits it too.
          <label className="field number">
            <input
              {...field}
              aria-labelledby={`${field.id}-label`}
              type="number"
              min={0}
              placeholder="No limit"
              value={request.timeout || ""}
              onChange={(event) =>
                edit({ timeout: wholeNumber(event.target.value) })
              }
            />
            {request.timeout > 0 && <span>ms</span>}
          </label>
        )}
      </Setting>
      <Setting
        field="tls"
        label="TLS verification"
        help={
          tls === "inherit"
            ? `${collectionTlsVerify ? "On" : "Off"} in the collection settings`
            : tls === "off"
              ? "The server certificate is not verified"
              : "The server certificate is verified"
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
                tls: next === "inherit" ? undefined : { verify: next === "on" },
              })
            }
          />
        )}
      </Setting>
      <Setting
        field="sendCookies"
        label="Send cookies"
        help="Send cookies from the collection cookie jar"
      >
        {(field) => (
          <Switch
            {...field}
            checked={request.sendCookies ?? true}
            onChange={(on) => edit({ sendCookies: on ? undefined : false })}
          />
        )}
      </Setting>
      <Setting
        field="followRedirects"
        label="Follow redirects"
        help="Automatically follow HTTP redirects"
      >
        {(field) => (
          <Switch
            {...field}
            checked={follow}
            onChange={(on) => edit({ followRedirects: on })}
          />
        )}
      </Setting>
      {follow && (
        <Setting
          field="maxRedirects"
          label="Max redirects"
          help="Maximum number of redirects to follow"
        >
          {(field) => (
            <div className="field number">
              <input
                {...field}
                type="number"
                min={0}
                value={request.maxRedirects ?? 5}
                onChange={(event) =>
                  edit({ maxRedirects: wholeNumber(event.target.value) })
                }
              />
            </div>
          )}
        </Setting>
      )}
    </div>
  )
}
