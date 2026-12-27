import { Lightbulb } from "lucide-react"
import { useState } from "react"
import type { ActionName } from "../keyboard/keys"
import { tipsFor } from "./tips"

/** One of the tips, another each time that an empty tab opens. */
export function Tip({
  keyFor,
}: {
  keyFor: (name: ActionName) => string | undefined
}) {
  const [at] = useState(Math.random)
  const tips = tipsFor(keyFor)
  return (
    <p className="empty tip">
      <Lightbulb size={16} />
      <span>
        {tips[Math.floor(at * tips.length)]!.map((part, index) =>
          index % 2 ? <kbd key={index}>{part}</kbd> : part,
        )}
      </span>
    </p>
  )
}
