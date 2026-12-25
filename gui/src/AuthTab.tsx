import { defaultAuth } from "../../src/auth/defaults"
import type { Auth } from "../../src/schema"
import {
  authFieldValue,
  getAuthRows,
  updateAuthField,
} from "../../src/ui/authRows"
import { Choice, Select, Setting, Switch } from "./controls"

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

export function AuthTab({
  auth,
  savedAuth,
  onChange,
}: {
  auth: Auth
  savedAuth: Auth
  onChange: (auth: Auth) => void
}) {
  return (
    <div className="settings">
      <Setting
        label="Type"
        help={
          auth.type === "inherit"
            ? "Uses the authentication of its folder or collection."
            : undefined
        }
      >
        {(field) => (
          <Select
            {...field}
            value={auth.type}
            onChange={(event) => {
              const type = event.target.value as Auth["type"]
              onChange(savedAuth.type === type ? savedAuth : defaultAuth(type))
            }}
          >
            {Object.entries(TYPES).map(([type, label]) => (
              <option key={type} value={type}>
                {label}
              </option>
            ))}
          </Select>
        )}
      </Setting>
      {getAuthRows(auth).map((row) => {
        const value = authFieldValue(auth, row.field)
        const set = (next: string | boolean) =>
          onChange(updateAuthField(auth, row.field, next))
        return (
          <Setting
            key={row.field}
            label={row.required ? `${row.label} *` : row.label}
            help={row.description}
            wide={row.kind !== "select" && row.kind !== "boolean"}
          >
            {(field) =>
              row.kind === "boolean" ? (
                <Switch {...field} checked={value === "true"} onChange={set} />
              ) : row.kind !== "select" ? (
                <input
                  {...field}
                  className="field mono"
                  // A variable name is not secret, and hiding it hides mistakes.
                  type={
                    row.isSecret && value && !value.startsWith("$")
                      ? "password"
                      : "text"
                  }
                  autoComplete="off"
                  spellCheck={false}
                  value={value}
                  onChange={(e) => set(e.target.value)}
                />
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
                  value={value}
                  onChange={(e) => set(e.target.value)}
                >
                  {row.items!.map(({ id, label }) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </Select>
              )
            }
          </Setting>
        )
      })}
    </div>
  )
}
