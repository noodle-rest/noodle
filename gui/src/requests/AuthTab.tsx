import { defaultAuth } from "../../../src/auth/defaults"
import type { Auth, OAuth2Auth } from "../../../src/schema"
import {
  authFieldValue,
  getAuthRows,
  updateAuthField,
} from "../../../src/ui/authRows"
import {
  Choice,
  NumberField,
  Select,
  Setting,
  Switch,
  optionsOf,
} from "../components/controls"
import { RowsEditor } from "../components/RowsEditor"
import { PathInput } from "../editor/PathInput"
import { VarInput } from "../editor/VarInput"
import { TokenActions } from "./TokenActions"
import type { Token } from "./useToken"

const TYPES: Record<Auth["type"], string> = {
  none: "None",
  inherit: "Inherit",
  bearer: "Bearer Token",
  basic: "Basic Auth",
  ntlm: "NTLMv2",
  api_key: "API Key",
  aws_sigv4: "AWS Signature v4",
  oauth1: "OAuth 1.0a",
  oauth2: "OAuth 2.0",
}

/** Where an inherited auth comes from, and how to open it. */
export interface Inherits {
  /** None when neither a folder nor the collection has one. */
  from?: { path: string; type: Auth["type"]; name: string }
  onOpen: (path: string) => void
}

function Inherited({ from, onOpen }: Inherits) {
  if (!from)
    return (
      <p className="empty dim inherited">
        No auth in its folders or the collection
      </p>
    )
  const place = from.path ? "folder" : "collection"
  return (
    <div className="empty inherited">
      <span>
        {from.type === "none" ? "No auth" : `Uses ${TYPES[from.type]}`}, from
        the {place} {from.name && <b>{from.name}</b>}
      </span>
      <button className="btn" onClick={() => onOpen(from.path)}>
        Open {place} auth
      </button>
    </div>
  )
}

export function AuthTab({
  auth,
  savedAuth,
  inherits,
  token,
  variables,
  onChange,
}: {
  auth: Auth
  savedAuth: Auth
  /** A collection has nothing to inherit. */
  inherits?: Inherits
  /** Of an OAuth 2 auth, also an inherited one. */
  token?: Token
  variables?: string[]
  onChange: (auth: Auth) => void
}) {
  return (
    <>
      {auth.type === "inherit" ? null : auth.type === "none" ? (
        <p className="empty dim">No auth</p>
      ) : (
        <div className="settings table">
          {getAuthRows(auth).map((row) => {
            if (auth.type === "oauth2" && row.kind === "parameters")
              return (
                <Parameters
                  key={row.field}
                  label={row.label}
                  help={row.description}
                  field={row.field}
                  auth={auth}
                  variables={variables}
                  onChange={onChange}
                />
              )
            const value = authFieldValue(auth, row.field)
            const set = (next: string | boolean) =>
              onChange(updateAuthField(auth, row.field, next))
            /** A key is a text or the path of a file; other fields have no such type. */
            const keyType = authFieldValue(auth, `${row.field}_type`)
            // One line would drop the line breaks of a pasted key.
            const isLong = row.field === "private_key" && keyType !== "file"
            const Input = keyType === "file" ? PathInput : VarInput
            return (
              <Setting
                key={row.field}
                label={row.required ? `${row.label} *` : row.label}
                help={row.description}
              >
                {(field) =>
                  row.kind === "boolean" ? (
                    <Switch
                      {...field}
                      checked={value === "true"}
                      onChange={set}
                    />
                  ) : row.field === "client_assertion_lifetime" ? (
                    <NumberField
                      {...field}
                      min={1}
                      value={value}
                      unit="s"
                      onChange={(seconds) => set(String(seconds))}
                    />
                  ) : row.kind !== "select" ? (
                    <div className={isLong ? "field lines" : "field"}>
                      <Input
                        {...field}
                        key={String(isLong)}
                        label={row.label}
                        placeholder={row.required ? "Required" : "Optional"}
                        value={value}
                        variables={variables}
                        multiline={isLong}
                        hidden={row.isSecret && keyType !== "file"}
                        onChange={set}
                      />
                    </div>
                  ) : row.items!.length <= 3 ? (
                    <Choice
                      {...field}
                      options={row.items!}
                      value={value}
                      onChange={set}
                    />
                  ) : (
                    <Select
                      {...field}
                      options={row.items!}
                      value={value}
                      onChange={set}
                    />
                  )
                }
              </Setting>
            )
          })}
        </div>
      )}
      <div className="toolbar" tabIndex={-1} data-field="auth">
        {token && <TokenActions token={token} />}
        <Select
          look="quiet"
          up
          aria-label="Auth type"
          options={optionsOf(TYPES).filter(
            ({ id }) => id !== "inherit" || inherits,
          )}
          value={auth.type}
          onChange={(type) =>
            onChange(savedAuth.type === type ? savedAuth : defaultAuth(type))
          }
        />
      </div>
      {/* After the type, which the keyboard reaches first. */}
      {auth.type === "inherit" && inherits && <Inherited {...inherits} />}
    </>
  )
}

/** The extra parameters that go in one place of one OAuth 2.0 request. */
function Parameters({
  label,
  help,
  field,
  auth,
  variables,
  onChange,
}: {
  label: string
  help?: string
  /** Such as `additional_parameters.token.body`. */
  field: string
  auth: OAuth2Auth
  variables?: string[]
  onChange: (auth: Auth) => void
}) {
  const [, phase, placement] = field.split(".") as [
    string,
    keyof OAuth2Auth["additional_parameters"],
    "query" | "header" | "body",
  ]
  const all = auth.additional_parameters[phase]
  return (
    <section className="group" aria-label={label}>
      <div className="what">
        <h3>{label}</h3>
        <small>{help}</small>
      </div>
      <RowsEditor
        hidden
        nouns="parameter"
        variables={variables}
        rows={all
          .filter((row) => row.placement === placement)
          .map(({ name, value, enabled }) => ({ name, value, enabled }))}
        onChange={(rows) =>
          onChange({
            ...auth,
            additional_parameters: {
              ...auth.additional_parameters,
              [phase]: [
                ...all.filter((row) => row.placement !== placement),
                ...rows.map(({ name, value, enabled }) => ({
                  name,
                  value,
                  enabled,
                  placement,
                })),
              ],
            },
          })
        }
      />
    </section>
  )
}
