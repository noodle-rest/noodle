import { ChevronDown } from "lucide-react"
import { useState } from "react"
import type { Auth, ScriptFields } from "../../../src/schema"
import {
  SCRIPT_TABS,
  scriptText,
  type ScriptField,
} from "../../../src/scriptAuthoring"
import type { AppState } from "../app/useAppState"
import { call } from "../backend/noodle"
import {
  Choice,
  optionsOf,
  Select,
  Setting,
  Switch,
} from "../components/controls"
import { Filled, Tabs } from "../components/Tabs"
import { AuthTab } from "../requests/AuthTab"
import { ScriptTab } from "../requests/ScriptTab"
import { DescriptionSetting } from "../requests/SettingsTab"
import { allRequests } from "../requests/tree"
import { CertificatesPage } from "./CertificatesPage"
import { CollectionsPage } from "./CollectionsPage"
import { SettingsPane, TextSetting } from "./fields"
import { KeyboardPage } from "./KeyboardPage"
import { isCollectionPage } from "./pages"
import { ProxyPage } from "./ProxyPage"

const LAYOUTS = optionsOf({
  stacked: "Stacked",
  "side-by-side": "Side by side",
})
const NO_AUTH: Auth = { type: "none" }

/** The open page of the settings. */
export function SettingsView({ app }: { app: AppState }) {
  const { preferences, settings, dir, keys, fromHome } = app
  const page = preferences.page!
  if (!preferences.app || (isCollectionPage(page) && !preferences.collection))
    return (
      <SettingsPane label="Settings">
        <p className="empty">Loading…</p>
      </SettingsPane>
    )
  switch (page) {
    case "appearance":
      return <Appearance app={app} />
    case "behavior":
      return <Behavior app={app} />
    case "proxy":
      return <ProxyPage key="app" settings={preferences} />
    case "collections":
      return (
        <CollectionsPage
          settings={preferences}
          collections={settings.collections}
          {...{ dir, fromHome }}
        />
      )
    case "keyboard":
      return (
        <KeyboardPage
          settings={preferences}
          keys={keys}
          changed={settings.keybinds}
        />
      )
    case "general":
      return <General key={dir} app={app} />
    case "auth":
      return <CollectionAuth app={app} />
    case "scripts":
      return <Scripts app={app} />
    case "collection-proxy":
      return <ProxyPage key={dir} settings={preferences} dir={dir} />
    case "certificates":
      return <CertificatesPage key={dir} settings={preferences} dir={dir} />
  }
}

function Appearance({ app }: { app: AppState }) {
  const { settings, configure, setPicker } = app
  return (
    <SettingsPane label="Appearance">
      <div className="settings table">
        <Setting label="Theme" help="Also changes the terminal app">
          {(props) => (
            <button
              {...props}
              className="field pick"
              aria-haspopup="dialog"
              onClick={() => setPicker("themes")}
            >
              <span className="name">{settings.theme}</span>
              <ChevronDown size={14} />
            </button>
          )}
        </Setting>
        <Setting label="Layout" help="Where the response goes">
          {(props) => (
            <Choice
              {...props}
              options={LAYOUTS}
              value={settings.layout}
              onChange={(layout) => configure({ layout })}
            />
          )}
        </Setting>
      </div>
    </SettingsPane>
  )
}

function Behavior({ app }: { app: AppState }) {
  const { settings, configure, preferences } = app
  const { editors, editor } = preferences.app!
  return (
    <SettingsPane label="Behavior">
      <div className="settings table">
        <Setting
          label="Confirm undo all"
          help="Ask before discarding every unsaved request and folder change"
        >
          {(props) => (
            <Switch
              {...props}
              checked={settings.confirm_undo_all}
              onChange={(on) => configure({ confirm_undo_all: on })}
            />
          )}
        </Setting>
        <Setting
          label="Format on save"
          help="Format scripts, tests, and JSON bodies when they are saved"
        >
          {(props) => (
            <Switch
              {...props}
              checked={settings.format_on_save}
              onChange={(on) => configure({ format_on_save: on })}
            />
          )}
        </Setting>
        <Setting
          label="External editor"
          help="Opens the folders of collections and settings from the terminal app"
        >
          {(props) => (
            <Select
              {...props}
              aria-label="External editor"
              options={
                editors.length
                  ? editors
                  : [{ id: "none" as never, label: "None found" }]
              }
              value={editor}
              disabled={!editors.length}
              onChange={(external_editor) =>
                preferences
                  .write(() => call("configure", { external_editor }))
                  .catch(preferences.fail)
              }
            />
          )}
        </Setting>
      </div>
    </SettingsPane>
  )
}

function General({ app }: { app: AppState }) {
  const { preferences, collection, dir, environment, switchEnvironment } = app
  const { field, changeCollection, write, fail } = preferences
  const saved = preferences.collection!
  const description = field(
    `${dir}\ndescription`,
    saved.description,
    (description) => changeCollection({ description: description ?? null }),
  )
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
    <SettingsPane label="General">
      <div className="settings table">
        <TextSetting
          label="Name"
          help="Shown in the lists; the name of the folder when empty"
          placeholder={dir.split(/[/\\]/).at(-1)}
          field={field(`${dir}\nname`, saved.name ?? "", (name) =>
            changeCollection({ name: name.trim() || null }),
          )}
        />
        <div className="contents" onBlur={description.onBlur}>
          <DescriptionSetting
            value={description.value}
            onChange={description.change}
          />
        </div>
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
        <Setting
          label="Cookie jar"
          help="Keep the cookies of responses, and send them again"
        >
          {(props) => (
            <Switch
              {...props}
              checked={saved.cookies?.enabled ?? true}
              onChange={(enabled) =>
                write(() => changeCollection({ cookies: { enabled } })).catch(
                  fail,
                )
              }
            />
          )}
        </Setting>
        {hook("setup", "Setup request", "Runs before a collection run")}
        {hook("teardown", "Teardown request", "Runs after a collection run")}
      </div>
    </SettingsPane>
  )
}

function CollectionAuth({ app }: { app: AppState }) {
  const { preferences, dir, variables } = app
  const saved = preferences.collection!.auth ?? NO_AUTH
  const auth = preferences.field(`${dir}\nauth`, saved, (auth) =>
    preferences.changeCollection({ auth: auth.type === "none" ? null : auth }),
  )
  return (
    <SettingsPane label="Auth" onBlur={auth.onBlur}>
      {auth.error && (
        <p className="error" role="alert">
          {auth.error}
        </p>
      )}
      <AuthTab
        auth={auth.value}
        savedAuth={saved}
        variables={variables}
        onChange={auth.change}
      />
    </SettingsPane>
  )
}

const SCRIPT_LABELS = SCRIPT_TABS.map(({ label }) => label)
const SCRIPT_JUMPS = { "Pre Script": "d", "Post Script": "f", Tests: "j" }

function Scripts({ app }: { app: AppState }) {
  const { preferences, dir, variables } = app
  const [id, setId] = useState<ScriptField>("preScript")
  const { label, phase } = SCRIPT_TABS.find((tab) => tab.id === id)!
  const { scripts, tests } = preferences.collection!
  const fields = preferences.field<ScriptFields>(
    `${dir}\nscripts`,
    { scripts, tests },
    ({ scripts, tests }) =>
      preferences.changeCollection({
        scripts: scripts ?? null,
        tests: tests ?? null,
      }),
  )
  return (
    <SettingsPane label="Scripts" onBlur={fields.onBlur}>
      <Tabs
        tabs={SCRIPT_LABELS}
        jumps={SCRIPT_JUMPS}
        value={label}
        onChange={(label) =>
          setId(SCRIPT_TABS.find((tab) => tab.label === label)!.id)
        }
        badges={Object.fromEntries(
          SCRIPT_TABS.map(({ label, phase }) => [
            label,
            !!scriptText(fields.value, phase).trim() && <Filled />,
          ]),
        )}
      />
      {fields.error && (
        <p className="error" role="alert">
          {fields.error}
        </p>
      )}
      <ScriptTab
        key={`${dir} ${phase}`}
        owner="collection"
        id=""
        phase={phase}
        fields={fields.value}
        edit={fields.change}
        dir={dir}
        variables={variables}
        requestIds={app.requestIds}
      />
    </SettingsPane>
  )
}
