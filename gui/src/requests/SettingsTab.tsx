import { lazy, Suspense, useRef } from "react"
import type { Request } from "../../../src/schema"
import {
  Choice,
  NumberField,
  Setting,
  Switch,
  TagsField,
} from "../components/controls"
import type { Edit } from "./RequestPane"

// Only needed once something has a description.
const Markdown = lazy(() => import("../components/Markdown"))

/** Of a request or a folder: formatted, and its Markdown while it is edited. */
export function DescriptionSetting({
  value = "",
  onChange,
}: {
  value?: string
  onChange: (description?: string) => void
}) {
  const text = useRef<HTMLTextAreaElement>(null)
  return (
    <Setting field="description" label="Description">
      {(field) => (
        <div className="description">
          {value.trim() && (
            <div
              className="field markdown"
              aria-hidden // The text says the same.
              onClick={() => {
                // Not after its text was selected to copy it.
                if (getSelection()?.isCollapsed) text.current!.focus()
              }}
            >
              <Suspense fallback={value}>
                <Markdown text={value} />
              </Suspense>
            </div>
          )}
          <textarea
            {...field}
            ref={text}
            className="field"
            placeholder="Add description (Markdown)"
            value={value}
            onChange={(event) => onChange(event.target.value || undefined)}
          />
        </div>
      )}
    </Setting>
  )
}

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
      <DescriptionSetting
        value={request.description}
        onChange={(description) => edit({ description })}
      />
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
          <NumberField
            {...field}
            min={0}
            placeholder="No limit"
            value={request.timeout || ""}
            unit={request.timeout > 0 ? "ms" : undefined}
            onChange={(timeout) => edit({ timeout })}
          />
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
            <NumberField
              {...field}
              min={0}
              value={request.maxRedirects ?? 5}
              onChange={(maxRedirects) => edit({ maxRedirects })}
            />
          )}
        </Setting>
      )}
    </div>
  )
}
