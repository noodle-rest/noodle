import { Ellipsis, X, type LucideIcon } from "lucide-react"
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
  icon: Icon,
  more,
}: {
  tabs: readonly T[]
  value: T
  onChange: (tab: T) => void
  badges?: Partial<Record<T, ReactNode>>
  /** The letters of the jump mode, for the tabs of a pane. */
  jumps?: Record<T, string>
  /** In the place of the name, which the tooltip then has with the badge. */
  icon?: LucideIcon
  /** The menu at the end. */
  more?: {
    /** Always at the top of it. */
    first: MenuItem[]
    /** The tabs that show only when they hold something, which it opens. */
    tabs: readonly (readonly [T, LucideIcon])[]
    jump: string
    /** Shows in the place of the tabs, with a button that closes it in that of the menu. */
    instead?: {
      title: ReactNode
      /** What the button does, and its key. */
      label: string
      shortcut?: string
      close: () => void
    }
  }
}) {
  const [menuAt, setMenuAt] = useState<DOMRect>()
  const list = useRef<HTMLDivElement>(null)
  // The tabs scroll when the pane is narrow. A number can come later than its tab.
  const hasBadge = !!badges[value]
  useEffect(() => {
    void list
      .current!.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" })
  }, [value, hasBadge])
  return (
    <div className="tabs" ref={list}>
      {more?.instead?.title ??
        tabs.map((tab) => (
          <button
            key={tab}
            // In the form of a dialog, it would submit.
            type="button"
            aria-pressed={tab === value}
            data-jump={jumps?.[tab]}
            {...(Icon && {
              className: "icon-button",
              "aria-label": tab,
              title: badges[tab] ? `${tab} (${badges[tab]})` : tab,
            })}
            onClick={({ currentTarget }) => {
              flushSync(() => onChange(tab))
              enter(currentTarget)
            }}
          >
            {Icon ? <Icon size={14} /> : tab}
            {!Icon && !!badges[tab] && <small>{badges[tab]}</small>}
          </button>
        ))}
      {more?.instead ? (
        <button
          key="close"
          type="button"
          className="add close"
          aria-label={more.instead.label}
          title={[more.instead.label, more.instead.shortcut]
            .filter(Boolean)
            .join("  ")}
          data-jump={more.jump}
          onClick={({ currentTarget, detail }) => {
            // A question before it closes gives the focus back, also to the text after Escape.
            if (detail) currentTarget.focus()
            more.instead!.close()
          }}
        >
          <X size={14} />
        </button>
      ) : (
        more && (
          <button
            key="more"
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
        )
      )}
      {more &&
        menuAt &&
        createPortal(
          <Menu
            label="More"
            x={menuAt.left}
            y={menuAt.bottom + 4}
            items={[
              ...more.first.map((item, at) => ({
                ...item,
                line: at === more.first.length - 1,
              })),
              ...more.tabs.map(([tab, icon]) => ({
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
