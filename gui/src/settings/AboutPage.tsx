import { BookOpen, GitBranch, Globe, Tag } from "lucide-react"
import { LINKS, type LinkName } from "../../../src/links"
import type { AppState } from "../app/useAppState"
import { call } from "../backend/noodle"

const ICONS = {
  GitHub: GitBranch,
  Releases: Tag,
  Website: Globe,
  Docs: BookOpen,
} satisfies Record<LinkName, unknown>

/** The logo of the website, in the color of the text. */
const Logo = () => (
  <svg width={128} height={128} viewBox="0 0 512 512" aria-hidden>
    <mask
      id="logo-cut"
      maskUnits="userSpaceOnUse"
      x={0}
      y={0}
      width={512}
      height={512}
    >
      <rect width={512} height={512} fill="#fff" />
      <rect y={264} width={512} height={24} />
      <rect x={200} y={162} width={36} height={48} rx={18} />
      <rect x={276} y={162} width={36} height={48} rx={18} />
      <path
        d="M187 334l52 42-52 42M269 420h56"
        fill="none"
        stroke="#000"
        strokeWidth={30}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </mask>
    <g mask="url(#logo-cut)" fill="currentColor">
      <path d="M256 30c-62 0-106 46-106 108 0 46 28 68 28 106v32h156v-32c0-38 28-60 28-106 0-62-44-108-106-108z" />
      <path
        d="M128 276v-14C128 212 42 216 42 154a36 36 0 0 1 72 0M384 276v-14C384 212 470 216 470 154a36 36 0 0 0-72 0"
        fill="none"
        stroke="currentColor"
        strokeWidth={38}
        strokeLinecap="round"
      />
      <path d="M48 276h416v26c0 78-44 136-106 162v8a12 12 0 0 1-12 12H166a12 12 0 0 1-12-12v-8C92 438 48 380 48 302z" />
    </g>
  </svg>
)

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
        <Logo />
        <h3>Noodle</h3>
        <p className="version">Version {version}</p>
        <button
          className={`btn update ${update.isNew ? "main" : ""}`}
          // Not disabled, which would take the focus away.
          aria-disabled={!update.run}
          onClick={update.run}
        >
          {update.label}
        </button>
        <p>Free, open-source REST client</p>
        <div className="links">
          {(Object.keys(LINKS) as LinkName[]).map((name) => {
            const Icon = ICONS[name]
            return (
              <button
                key={name}
                className="btn"
                onClick={() => call("openLink", { name }).catch(fail)}
              >
                <Icon size={14} />
                {name}
              </button>
            )
          })}
        </div>
      </div>
      <small>Apache 2.0 license</small>
    </div>
  )
}
