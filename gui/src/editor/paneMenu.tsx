import { BookText, FileCode, GitCompare } from "lucide-react"
import { Filled } from "../components/Tabs"
import type { YamlView } from "./YamlEditor"

/** The documentation of the open request or folder, which shows like its YAML. */
export interface DocumentationView {
  isOpen: boolean
  /** It has a text. */
  filled: boolean
  toggle: () => void
  /** What `toggle` does. */
  label: string
}

/** What Git says about the open request, which shows like its YAML too. */
export interface ChangesView {
  isOpen: boolean
  /** Whether something changed since the last commit. */
  isUseful: boolean
  toggle: () => void
  label: string
  /** Of what shows. */
  title: string
}

/** What the menu of the tabs always has, and what shows in the place of both while one of it is open. */
export const paneMenu = (
  yaml: YamlView,
  docs: DocumentationView,
  changes?: ChangesView,
) => ({
  jump: "o",
  first: [
    {
      label: yaml.label,
      shortcut: yaml.shortcut,
      icon: FileCode,
      run: yaml.toggle,
    },
    {
      label: docs.label,
      badge: docs.filled && <Filled />,
      icon: BookText,
      run: docs.toggle,
    },
    ...(changes?.isUseful
      ? [{ label: changes.label, icon: GitCompare, run: changes.toggle }]
      : []),
  ],
  instead: changes?.isOpen
    ? {
        title: <span className="instead">{changes.title}</span>,
        label: changes.label,
        close: changes.toggle,
      }
    : yaml.isOpen
      ? {
          title: (
            <span className="instead mono" title={yaml.file}>
              {yaml.file}
            </span>
          ),
          label: yaml.label,
          shortcut: yaml.shortcut,
          close: yaml.toggle,
        }
      : docs.isOpen
        ? {
            title: <span className="instead">Documentation</span>,
            label: docs.label,
            close: docs.toggle,
          }
        : undefined,
})
