import { defaultAuth } from "../../src/auth/defaults"
import type { Auth } from "../../src/schema"
import {
  authFieldValue,
  getAuthRows,
  updateAuthField,
} from "../../src/ui/authRows"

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
    <div className="fields">
      <label>
        <span>Type</span>
        <select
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
        </select>
        {auth.type === "inherit" && (
          <small>Uses the authentication of its folder or collection.</small>
        )}
      </label>
      {getAuthRows(auth).map((row) => {
        const value = authFieldValue(auth, row.field)
        const set = (next: string | boolean) =>
          onChange(updateAuthField(auth, row.field, next))
        return (
          <label key={row.field}>
            <span>
              {row.label}
              {row.required && " *"}
            </span>
            {row.kind === "select" ? (
              <select value={value} onChange={(e) => set(e.target.value)}>
                {row.items!.map(({ id, label }) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            ) : row.kind === "boolean" ? (
              <input
                type="checkbox"
                checked={value === "true"}
                onChange={(e) => set(e.target.checked)}
              />
            ) : (
              <input
                className="mono"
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
            )}
            {row.description && <small>{row.description}</small>}
          </label>
        )
      })}
    </div>
  )
}
