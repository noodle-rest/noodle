import { X } from "lucide-react"
import { useState } from "react"
import { call } from "../backend/noodle"
import { Choice, optionsOf, Setting, Switch } from "../components/controls"
import { SettingsPane, TextSetting } from "./fields"
import type { SettingsState } from "./useSettings"

const APP_MODES = optionsOf({ system: "System", custom: "Custom", off: "Off" })
const COLLECTION_MODES = optionsOf({
  inherit: "Inherit",
  custom: "Custom",
  off: "Off",
})
const HELP = {
  system: "Uses HTTP_PROXY, HTTPS_PROXY, and NO_PROXY of the environment",
  inherit: "Uses the proxy of Noodle",
  custom: "Sends the requests through this proxy",
  off: "Connects without a proxy",
}
type Mode = keyof typeof HELP

/** The proxy of the app or, with a collection, of its requests. */
export function ProxyPage({
  settings,
  dir,
}: {
  settings: SettingsState
  dir?: string
}) {
  const { app, collection, field, write, commit, drop } = settings
  const { proxy, hasPassword, vaultError } = (dir ? collection : app)!
  const key = (name: string) => `${dir ?? ""}\nproxy ${name}`
  const savedMode: Mode = proxy?.mode ?? (dir ? "inherit" : "system")
  // Neither can be saved before it has its text. A custom proxy shows in place of
  // the saved mode, until that changes.
  const [customFor, setCustomFor] = useState<Mode>()
  const [hasLogin, setHasLogin] = useState(false)
  const custom = proxy?.mode === "custom" ? proxy : undefined
  const mode = customFor === savedMode ? "custom" : savedMode

  const store = (next: { mode: Mode } & { url?: string; bypass?: string[] }) =>
    dir
      ? call("changeCollection", { dir, change: { proxy: next as never } })
      : call("configure", { proxy: next as never })
  /** From what is saved by then: the other field can have changed just before. */
  const change = async (change: { url?: string; bypass?: string[] }) => {
    const { proxy } = dir
      ? await call("collectionSettings", { dir })
      : await call("appSettings", undefined)
    const { url = "", bypass } = proxy?.mode === "custom" ? proxy : {}
    return store({ mode: "custom", url, bypass, ...change })
  }
  const run = (action: () => Promise<unknown>) =>
    void write(action).catch((error: Error) => settings.fail(error))

  const url = field(key("url"), custom?.url ?? "", (url) => change({ url }))
  const bypass = field(
    key("bypass"),
    custom?.bypass?.join(", ") ?? "",
    (text) => change({ bypass: text.split(",") }),
  )
  const isLoggedIn = !!custom?.auth || hasLogin
  const username = field(key("username"), "", async (username) => {
    await call("saveProxyLogin", { dir, username })
    // It could not be saved before the username.
    void commit(key("password"))
  })
  const password = field(key("password"), "", (password) =>
    call("saveProxyLogin", { dir, password }),
  )
  return (
    <SettingsPane label="Proxy">
      <div className="settings table">
        <Setting label="Proxy" help={HELP[mode]}>
          {(props) => (
            <Choice<Mode>
              {...props}
              options={dir ? COLLECTION_MODES : APP_MODES}
              value={mode}
              onChange={(mode) => {
                setCustomFor(mode === "custom" ? savedMode : undefined)
                if (mode === "custom") return
                drop(key(""))
                setHasLogin(false)
                run(() => store({ mode }))
              }}
            />
          )}
        </Setting>
        {mode === "custom" && (
          <>
            <TextSetting
              label="Proxy URL"
              help={custom ? undefined : "Enter it to use the proxy"}
              placeholder="http://proxy.example.com:8080"
              field={url}
            />
            <TextSetting
              label="Bypass hosts"
              help="Separated by commas: hosts, .domains, IPs, ports, or *"
              placeholder="localhost, .example.com"
              disabled={!custom}
              field={bypass}
            />
            <Setting
              label="Authentication"
              help={
                vaultError ??
                "The login stays in the credential vault of the system"
              }
              warn={!!vaultError}
            >
              {(props) => (
                <Switch
                  {...props}
                  disabled={!custom}
                  checked={isLoggedIn}
                  onChange={(on) => {
                    setHasLogin(on)
                    if (on) return
                    drop(key("username"))
                    drop(key("password"))
                    // Also when a username is still being saved.
                    run(() => call("removeProxyLogin", { dir }))
                  }}
                />
              )}
            </Setting>
            {isLoggedIn && (
              <>
                <TextSetting
                  label="Username"
                  placeholder={custom?.auth ? "Stored" : "Required"}
                  field={username}
                />
                <TextSetting
                  type="password"
                  label="Password"
                  placeholder={hasPassword ? "••••••••" : "Optional"}
                  field={password}
                  remove={
                    hasPassword && (
                      <button
                        className="icon-button remove"
                        aria-label="Remove the stored password"
                        title="Remove the stored password"
                        tabIndex={-1}
                        onClick={() =>
                          run(() =>
                            call("saveProxyLogin", { dir, password: "" }),
                          )
                        }
                      >
                        <X size={14} />
                      </button>
                    )
                  }
                />
              </>
            )}
          </>
        )}
      </div>
    </SettingsPane>
  )
}
