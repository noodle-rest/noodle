import { FolderOpen } from "lucide-react"
import type { ReactNode } from "react"
import type { RunItem } from "./runner"

export const Tags = ({ tags }: { tags: string[] }) => (
  <>
    {tags.map((tag) => (
      <span key={tag} className="tag plain">
        {tag}
      </span>
    ))}
  </>
)

/** Only those that its folder does not have. */
export const ownTags = ({ tags, folderTags }: RunItem) =>
  tags.filter((tag) => !folderTags.includes(tag))

/** The folder of the requests under it, with its tags. */
export function FolderName({
  item: { folders, folderTags },
  children,
}: {
  item: RunItem
  /** Before the name. */
  children?: ReactNode
}) {
  const around = folders.slice(0, -1).join(" / ")
  return (
    <>
      {children}
      {folders.length > 0 && <FolderOpen size={16} />}
      <span className="name" title={folders.join(" / ")}>
        {around && <span className="around">{around}</span>}
        <span>{folders.at(-1) ?? "Not in a folder"}</span>
      </span>
      <span className="end">
        <Tags tags={folderTags} />
      </span>
    </>
  )
}
