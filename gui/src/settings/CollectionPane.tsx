import type { Auth, ScriptFields } from "../../../src/schema"
import { SCRIPT_TABS, scriptText } from "../../../src/scriptAuthoring"
import type { AppState } from "../app/useAppState"
import { call } from "../backend/noodle"
import { Select, Setting } from "../components/controls"
import { Filled, Tabs } from "../components/Tabs"
import { CookiesTab } from "../cookies/CookiesTab"
import { useCookieJar } from "../cookies/useCookieJar"
import { AuthTab } from "../requests/AuthTab"
import { ScriptTab } from "../requests/ScriptTab"
import { DocumentationTab } from "../requests/DocumentationTab"
import { allRequests } from "../requests/tree"
import { CertificatesTab } from "./CertificatesTab"
import { TextSetting } from "./fields"
import { COLLECTION_JUMPS, COLLECTION_TABS } from "./pages"
import { ProxyPage } from "./ProxyPage"

const NO_AUTH: Auth = { type: "none" }

/** The settings of the open collection, as tabs like those of a folder. */
export function CollectionPane({ app }: { app: AppState }) {
  const { preferences, dir, variables, requestIds } = app
  const { tab, openTab, field, changeCollection } = preferences
  const saved = preferences.collection
  const savedAuth = saved?.auth ?? NO_AUTH
  const auth = field(`${dir}\nauth`, savedAuth, (auth) =>
    changeCollection({ auth: auth.type === "none" ? null : auth }),
  )
  const scripts = field<ScriptFields>(
    `${dir}\nscripts`,
    { scripts: saved?.scripts, tests: saved?.tests },
    ({ scripts, tests }) =>
      changeCollection({ scripts: scripts ?? null, tests: tests ?? null }),
  )
  const description = field(
    `${dir}\ndescription`,
    saved?.description,
    (description) => changeCollection({ description: description ?? null }),
  )
  const jar = useCookieJar(
    dir,
    preferences,
    Object.values(app.opened).filter(({ sending }) => sending).length,
  )
  const phase = SCRIPT_TABS.find(({ label }) => label === tab)?.phase
  const inDocumentation = tab === "Documentation"
  const draft =
    tab === "Auth"
      ? auth
      : inDocumentation
        ? description
        : phase
          ? scripts
          : undefined
  return (
    <section
      className="pane"
      data-pane="request"
      aria-label="Collection"
      tabIndex={-1}
      onBlur={draft?.onBlur}
    >
      <Tabs
        tabs={COLLECTION_TABS}
        jumps={COLLECTION_JUMPS}
        value={tab}
        onChange={openTab}
        badges={{
          Auth: auth.value.type !== "none" && <Filled />,
          ...Object.fromEntries(
            SCRIPT_TABS.map(({ label, phase }) => [
              label,
              !!scriptText(scripts.value, phase).trim() && <Filled />,
            ]),
          ),
          Documentation: !!description.value?.trim() && <Filled />,
          Proxy: (saved?.proxy?.mode ?? "inherit") !== "inherit" && <Filled />,
          Certificates: saved?.tls?.clientCertificates?.length,
          Cookies: jar.saved?.cookies.length,
        }}
      />
      {draft?.error && (
        <p className="error" role="alert">
          {draft.error}
        </p>
      )}
      {!saved ? (
        <p className="empty">Loading…</p>
      ) : tab === "General" ? (
        <General key={dir} app={app} />
      ) : tab === "Auth" ? (
        <AuthTab
          auth={auth.value}
          savedAuth={savedAuth}
          token={app.token}
          variables={variables}
          onChange={auth.change}
        />
      ) : inDocumentation ? (
        <DocumentationTab
          key={dir}
          value={description.value}
          onChange={description.change}
        />
      ) : tab === "Proxy" ? (
        <ProxyPage key={dir} settings={preferences} dir={dir} />
      ) : tab === "Certificates" ? (
        <CertificatesTab key={dir} settings={preferences} dir={dir} />
      ) : tab === "Cookies" ? (
        <CookiesTab key={dir} app={app} jar={jar} />
      ) : (
        <ScriptTab
          key={`${dir} ${phase}`}
          owner="collection"
          id=""
          phase={phase!}
          fields={scripts.value}
          edit={scripts.change}
          {...{ dir, variables, requestIds }}
          onOpenInEditor={(path) => app.openInEditor({ dir, path })}
        />
      )}
    </section>
  )
}

function General({ app }: { app: AppState }) {
  const { preferences, collection, dir, environment, switchEnvironment } = app
  const { field, changeCollection, write, fail } = preferences
  const saved = preferences.collection!
  const requests = allRequests(collection?.tree ?? [])
  const hook = (stage: "setup" | "teardown", label: string, help: string) => {
    const other = saved.hooks?.[stage === "setup" ? "teardown" : "setup"]
    return (
      <Setting label={label} help={help}>
        {(props) => (
          <Select
            {...props}
            aria-label={label}
            options={[
              { id: "", label: "None" },
              ...requests
                .filter(({ id }) => id !== other)
                .map(({ id, name }) => ({ id, label: `${name} (${id})` })),
            ]}
            value={saved.hooks?.[stage] ?? ""}
            onChange={(id) =>
              write(async () => {
                const { hooks } = await call("collectionSettings", { dir })
                return changeCollection({
                  hooks: { ...hooks, [stage]: id || undefined },
                })
              }).catch(fail)
            }
          />
        )}
      </Setting>
    )
  }
  return (
    <div className="settings table">
      <TextSetting
        label="Name"
        help="Shown in the lists; the name of the folder when empty"
        placeholder={dir.split(/[/\\]/).at(-1)}
        field={field(`${dir}\nname`, saved.name ?? "", (name) =>
          changeCollection({ name: name.trim() || null }),
        )}
      />
      <Setting label="Active environment">
        {(props) => (
          <Select
            {...props}
            aria-label="Active environment"
            options={[
              { id: "", label: "No environment" },
              ...(collection?.environments ?? []).map(({ name }) => ({
                id: name,
                label: name,
                dot: app.environmentColor(name),
              })),
            ]}
            value={environment ?? ""}
            onChange={(name) => switchEnvironment(name || undefined)}
          />
        )}
      </Setting>
      <TextSetting
        label="Timeline entries"
        help="Saved for each request; 0 saves none"
        placeholder="50"
        inputMode="numeric"
        field={field(
          `${dir}\ntimeline`,
          String(saved.timelineMaxEntries ?? ""),
          async (text) => {
            const entries = Number(text)
            if (text.trim() && !/^\d{1,15}$/.test(text.trim()))
              throw new Error("Enter a whole number, or nothing for 50")
            return changeCollection({
              timelineMaxEntries: text.trim() ? entries : null,
            })
          },
        )}
      />
      {hook("setup", "Setup request", "Runs before a collection run")}
      {hook("teardown", "Teardown request", "Runs after a collection run")}
      <Setting label="Export" help="As OpenAPI, or for Postman">
        {(props) => (
          <button
            {...props}
            className="btn"
            onClick={() => app.setDialog("export")}
          >
            Export collection
          </button>
        )}
      </Setting>
    </div>
  )
}
