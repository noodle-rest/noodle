import { ArrowDown, ArrowUp, X } from "lucide-react"
import { useState } from "react"
import { call, type Settings } from "../backend/noodle"
import { Setting } from "../components/controls"
import { Dialog } from "../components/Dialog"
import { isMac } from "../platform"
import { PathSetting } from "./fields"
import type { SettingsState } from "./useSettings"

const MOVE = isMac ? "⌘" : "Ctrl+"

/** The collections that both apps list. */
export function CollectionsPage({
  settings,
  collections,
  dir,
  fromHome,
}: {
  settings: SettingsState
  collections: Settings["collections"]
  /** Of the open one. */
  dir: string
  fromHome: (path: string) => string
}) {
  const { field, write, fail } = settings
  const [removing, setRemoving] = useState<{ path: string; name: string }>()
  const move = (path: string, by: number | "out") =>
    write(() => call("moveCollection", { path, by }))
  return (
    <>
      <div className="card">
        <PathSetting
          kind="folder"
          label="Add a collection"
          help="The folder of a Noodle collection"
          placeholder="@/projects/api"
          field={field("collection path", "", (path) =>
            call("registerCollection", { path }),
          )}
        />
      </div>
      {collections.length > 0 && (
        <div className="card">
          {collections.map(({ path, name }, index) => {
            const step = (by: -1 | 1) => {
              if (collections[index + by]) move(path, by).catch(fail)
            }
            return (
              <div
                key={path}
                className="contents"
                onKeyDown={({ key, ctrlKey, metaKey }) => {
                  const by = { ArrowUp: -1, ArrowDown: 1 }[key]
                  if (by && (ctrlKey || metaKey)) step(by as -1 | 1)
                }}
              >
                <Setting
                  label={name}
                  help={`${fromHome(path)}${path === dir ? " · open" : ""}`}
                >
                  {(props) => (
                    <div className="actions">
                      <button
                        {...props}
                        className="icon-button"
                        aria-label={`Move ${name} up`}
                        title={`Move up  ${MOVE}↑`}
                        tabIndex={-1}
                        disabled={!index}
                        onClick={() => step(-1)}
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        className="icon-button"
                        aria-label={`Move ${name} down`}
                        title={`Move down  ${MOVE}↓`}
                        tabIndex={-1}
                        disabled={index === collections.length - 1}
                        onClick={() => step(1)}
                      >
                        <ArrowDown size={14} />
                      </button>
                      <button
                        className="icon-button remove"
                        aria-label={`Remove ${name} from the list`}
                        title="Remove from the list"
                        tabIndex={-1}
                        onClick={() => setRemoving({ path, name })}
                      >
                        <X size={14} />
                      </button>
                    </div>
                  )}
                </Setting>
              </div>
            )
          })}
        </div>
      )}
      {removing && (
        <Dialog
          title={`Remove ${removing.name} from the list?`}
          confirm="Remove"
          danger
          onClose={() => setRemoving(undefined)}
          onConfirm={() => move(removing.path, "out")}
        >
          <p>Its files stay where they are, so you can add it again.</p>
        </Dialog>
      )}
    </>
  )
}
