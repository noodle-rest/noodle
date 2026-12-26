import { defaultAuth } from "../../../src/auth/defaults"
import type { Auth } from "../../../src/schema"
import {
  authFieldValue,
  getAuthRows,
  updateAuthField,
} from "../../../src/ui/authRows"
import {
  Choice,
  Select,
  Setting,
  Switch,
  optionsOf,
} from "../components/controls"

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
        field="auth"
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
            options={optionsOf(TYPES)}
            value={auth.type}
            onChange={(type) =>
              onChange(savedAuth.type === type ? savedAuth : defaultAuth(type))
            }
          />
        )}
      </Setting>
      {getAuthRows(auth).map((row) => {
        const value = authFieldValue(auth, row.field)
        const set = (next: string | boolean) =>
          onChange(updateAuthField(auth, row.field, next))
        // A variable name is not secret, and hiding it hides mistakes.
        const isHidden = row.isSecret && value && !value.startsWith("$")
        // An input would drop the line breaks of a pasted key.
        const isKey =
          auth.type === "oauth1" &&
          row.field === "private_key" &&
          auth.private_key_type !== "file"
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
              ) : isKey ? (
                <textarea
                  {...field}
                  className={isHidden ? "field mono hidden-text" : "field mono"}
                  autoComplete="off"
                  spellCheck={false}
                  value={value}
                  onChange={(e) => set(e.target.value)}
                />
              ) : row.kind !== "select" ? (
                <input
                  {...field}
                  className="field mono"
                  type={isHidden ? "password" : "text"}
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
  )
}
