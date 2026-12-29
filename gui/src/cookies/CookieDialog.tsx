import { call } from "../backend/noodle"
import { Select } from "../components/controls"
import { Dialog, NameField } from "../components/Dialog"
import {
  cookieKey,
  cookieProblem,
  expiryFrom,
  expiryText,
  type JarCookie,
} from "./cookies"

const FLAGS = [
  ["secure", "Secure"],
  ["httpOnly", "HttpOnly"],
  ["hostOnly", "Host only"],
] as const

/** Adds a cookie to the jar, or changes one. */
export function CookieDialog({
  dir,
  cookie,
  onSaved,
  onClose,
}: {
  dir: string
  /** The one to change. */
  cookie?: JarCookie
  /** With the key of the saved cookie. */
  onSaved: (key: string) => Promise<void>
  onClose: () => void
}) {
  const save = async (values: Record<string, string>) => {
    const next: JarCookie = {
      name: values.name!.trim(),
      value: values.value!,
      domain: values.domain!.trim().replace(/^\./, "").toLowerCase(),
      path: values.path!.trim() || "/",
      expires: expiryFrom(values.expires!, cookie?.expires),
      secure: "secure" in values,
      httpOnly: "httpOnly" in values,
      hostOnly: "hostOnly" in values,
      sameSite: (values.sameSite || undefined) as JarCookie["sameSite"],
    }
    await call("saveCookie", { dir, before: cookie, cookie: next }).catch(
      (error: Error) => {
        throw new Error(
          cookieProblem(error.message, "The cookie was not saved"),
          { cause: error },
        )
      },
    )
    await onSaved(cookieKey(next))
  }
  const text = (
    label: string,
    name: string,
    value = "",
    props: { placeholder?: string; required?: boolean } = {},
  ) => (
    <label>
      <span>{label}</span>
      <input
        className="field"
        name={name}
        defaultValue={value}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        {...props}
      />
    </label>
  )
  return (
    <Dialog
      title={cookie ? "Edit cookie" : "New cookie"}
      confirm={cookie ? "Save" : "Add"}
      onConfirm={save}
      onClose={onClose}
    >
      <NameField value={cookie?.name} />
      {text("Value", "value", cookie?.value)}
      {text("Domain", "domain", cookie?.domain, { required: true })}
      {text("Path", "path", cookie?.path ?? "/")}
      {text("Expires", "expires", expiryText(cookie?.expires ?? null), {
        placeholder: "When the session ends",
      })}
      <label>
        <span>SameSite</span>
        <Select
          name="sameSite"
          aria-label="SameSite"
          defaultValue={cookie?.sameSite ?? ""}
          options={[
            { id: "", label: "Not set" },
            { id: "strict", label: "Strict" },
            { id: "lax", label: "Lax" },
            { id: "none", label: "None" },
          ]}
        />
      </label>
      <div className="checks">
        {FLAGS.map(([name, label]) => (
          <label key={name}>
            <input
              type="checkbox"
              className="check"
              name={name}
              defaultChecked={cookie ? cookie[name] : name === "hostOnly"}
            />
            {label}
          </label>
        ))}
      </div>
    </Dialog>
  )
}
