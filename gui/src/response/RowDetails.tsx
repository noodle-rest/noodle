import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react"
import { formatBody } from "./formatBody"
import { ResponseBody } from "./ResponseBody"

const NO_HEADERS = {}

/** All of the text of a row, below it, with its JSON formatted. */
export function RowDetails({
  text,
  label,
  wrap,
  onHeight,
  children,
}: {
  text: string
  label: string
  wrap?: boolean
  onHeight: (height: number) => void
  /** What shows before the text. */
  children?: ReactNode
}) {
  const box = useRef<HTMLDivElement>(null)
  const report = useRef(onHeight)
  report.current = onHeight
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() =>
      report.current(box.current!.offsetHeight),
    )
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])
  const formatted = useMemo(() => formatBody(text, NO_HEADERS) ?? text, [text])
  return (
    <div className="details" ref={box}>
      {children}
      <ResponseBody
        text={formatted}
        raw={text}
        headers={NO_HEADERS}
        label={label}
        wrap={wrap}
      />
    </div>
  )
}
