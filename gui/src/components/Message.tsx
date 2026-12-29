import { CircleAlert, TriangleAlert } from "lucide-react"
import type { ReactNode } from "react"

/** What went wrong, or what to know, as a card with what can be done about it. */
export function Message({
  title,
  warning,
  children,
  actions,
}: {
  title: string
  /** It still works, unlike with an error. */
  warning?: boolean
  children?: ReactNode
  actions?: ReactNode
}) {
  const Icon = warning ? TriangleAlert : CircleAlert
  return (
    <div
      className={warning ? "callout caution" : "callout"}
      role={warning ? "status" : "alert"}
    >
      <Icon size={16} />
      <div>
        <strong>{title}</strong>
        {children && <span>{children}</span>}
      </div>
      {actions && <div className="answers">{actions}</div>}
    </div>
  )
}

/** The message of an error: its first line, and the explanation in the others. */
export function ErrorMessage({ text }: { text: string }) {
  const [title, ...rest] = text.split("\n")
  return <Message title={title!}>{rest.join("\n")}</Message>
}
