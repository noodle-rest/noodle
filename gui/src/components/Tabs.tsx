import { Ellipsis, type LucideIcon } from "lucide-react"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { createPortal, flushSync } from "react-dom"
import { enterPane, type Pane } from "../keyboard/navigation"
import { Menu, type MenuItem } from "./Menu"

/** Marks a tab that holds something. */
export const Filled = () => (
  <i className="filled" role="img" aria-label="Not empty" />
)

/** Selects the first row under the tabs, for the arrows. A dialog can be inside a pane. */
function enter(tab: HTMLElement) {
  const { pane } = tab.closest<HTMLElement>("[data-pane], dialog")!.dataset
  if (pane) enterPane(pane as Pane)
}

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  badges = {},
  jumps,
  more,
}: {
  tabs: readonly T[]
  value: T
  onChange: (tab: T) => void
  badges?: Partial<Record<T, ReactNode>>
  /** The letters of the jump mode, for the tabs of a pane. */
  jumps?: Record<T, string>
  /** The menu at the end. */
  more?: {
    /** Always at the top of it. */
    first: MenuItem
    /** The tabs that show only when they hold something, which it opens. */
    tabs: readonly (readonly [T, LucideIcon])[]
    jump: string
    /** Shows in the place of all tabs, which the menu does not open then. */
    instead?: ReactNode
  }
}) {
  const [menuAt, setMenuAt] = useState<DOMRect>()
  const list = useRef<HTMLDivElement>(null)
  // The tabs scroll when the pane is narrow.
  useEffect(() => {
    void list
      .current!.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [value])
  return (
    <div className="tabs" ref={list}>
      {more?.instead ??
        tabs.map((tab) => (
          <button
            key={tab}
            // In the form of a dialog, it would submit.
            type="button"
            aria-pressed={tab === value}
            data-jump={jumps?.[tab]}
            onClick={({ currentTarget }) => {
              flushSync(() => onChange(tab))
              enter(currentTarget)
            }}
          >
            {tab}
            {!!badges[tab] && <small>{badges[tab]}</small>}
          </button>
        ))}
      {more && (
        <button
          type="button"
          className="add"
          aria-label="More"
          title="More"
          aria-haspopup="menu"
          aria-expanded={!!menuAt}
          data-jump={more.jump}
          onClick={({ currentTarget }) => {
            currentTarget.focus() // Safari's engine does not focus a clicked button.
            setMenuAt(currentTarget.getBoundingClientRect())
          }}
        >
          <Ellipsis size={14} />
        </button>
      )}
      {more &&
        menuAt &&
        createPortal(
          <Menu
            label="More"
            x={menuAt.left}
            y={menuAt.bottom + 4}
            items={[
              { ...more.first, line: true },
              ...(more.instead ? [] : more.tabs).map(([tab, icon]) => ({
                label: tab,
                icon,
                off: tabs.includes(tab),
                run: () => {
                  flushSync(() => onChange(tab))
                  // After the menu, which gives the focus back to its button.
                  queueMicrotask(() => enter(list.current!))
                },
              })),
            ]}
            onClose={() => setMenuAt(undefined)}
          />,
          document.body,
        )}
    </div>
  )
}
