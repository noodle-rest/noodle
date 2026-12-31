import { BookOpen, GitBranch, Globe, Tag } from "lucide-react"
import { LINKS, type LinkName } from "../../../src/links"
import icon from "../../src-tauri/icons/icon.svg"
import type { AppState } from "../app/useAppState"
import { call } from "../backend/noodle"

const ICONS = {
  GitHub: GitBranch,
  Releases: Tag,
  Website: Globe,
  Docs: BookOpen,
} satisfies Record<LinkName, unknown>

/** The version of noodle, and its pages, which open in the browser. */
export function AboutPage({
  version,
  update,
  fail,
}: {
  version: string
  update: AppState["update"]
  fail: (error: Error) => void
}) {
  return (
    <div className="about">
      <div>
        <header>
          <img src={icon} alt="" />
          <div>
            <h3>Noodle</h3>
            <p>Version {version}</p>
            <p>Free, open-source REST client</p>
          </div>
          <button
            className={`btn update ${update.isNew ? "main" : ""}`}
            // Not disabled, which would take the focus away.
            aria-disabled={!update.run}
            onClick={update.run}
          >
            {update.label}
          </button>
        </header>
        <div className="card links">
          {(Object.keys(LINKS) as LinkName[]).map((name) => {
            const Icon = ICONS[name]
            return (
              <button
                key={name}
                onClick={() => call("openLink", { name }).catch(fail)}
              >
                <Icon size={14} />
                {name}
                <span aria-hidden>
                  {LINKS[name].replace(/^https:\/\/(github\.com\/)?|\/$/g, "")}
                </span>
              </button>
            )
          })}
        </div>
      </div>
      <small>Apache 2.0 license</small>
    </div>
  )
}
