import { Copy, Minus, Square, X } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { isMaximized, pressWindowButton } from "../backend/noodle"

/** The buttons of the window on Windows and Linux, where it has no title bar of the system. */
export function WindowButtons() {
  const [maximized, setMaximized] = useState<boolean | null>(null)
  useEffect(() => {
    // The keys of the system and a double click on the header change it too.
    const read = () => void isMaximized().then(setMaximized)
    read()
    addEventListener("resize", read)
    return () => removeEventListener("resize", read)
  }, [])
  const bar = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // An open dialog makes the page inert, so a click over them only reaches the dialog.
    const press = (event: MouseEvent) => {
      if (!(event.target instanceof HTMLDialogElement)) return
      const { clientX: x, clientY: y } = event
      const button = [...(bar.current?.querySelectorAll("button") ?? [])].find(
        (it) => {
          const { left, right, bottom } = it.getBoundingClientRect()
          return x >= left && x < right && y < bottom
        },
      )
      if (!button) return
      event.preventDefault()
      event.stopPropagation() // It would close the dialog.
      if (event.type === "click") button.click()
    }
    const types = ["pointerdown", "mousedown", "click"] as const
    for (const type of types) addEventListener(type, press, true)
    return () => {
      for (const type of types) removeEventListener(type, press, true)
    }
  }, [])
  if (maximized === null) return null
  const buttons = [
    ["minimize", "Minimize", Minus],
    ["maximize", maximized ? "Restore" : "Maximize", maximized ? Copy : Square],
    ["close", "Close", X],
  ] as const
  return (
    <div className="window-buttons" ref={bar}>
      {buttons.map(([button, label, Icon]) => (
        <button
          key={button}
          tabIndex={-1}
          aria-label={`${label} window`}
          title={label}
          // The focus stays where it is, like with the buttons of the system.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => pressWindowButton(button)}
        >
          <Icon size={button === "close" ? 16 : 13} strokeWidth={1.25} />
        </button>
      ))}
    </div>
  )
}
