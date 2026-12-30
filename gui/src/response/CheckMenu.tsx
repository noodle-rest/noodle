import { CircleCheck, Equal, Funnel, Hash, Variable } from "lucide-react"
import type { ResponseAssertion } from "../../../src/schema"
import { Menu } from "../components/Menu"
import { checksOf, type CheckedValue } from "./checkValue"

/** What to do with a value of the response: check it, keep it, or filter by its path. */
export function CheckMenu({
  at,
  value,
  onCheck,
  onCapture,
  onFilter,
  onClose,
}: {
  /** The button that opened it. */
  at: DOMRect
  value: CheckedValue
  onCheck: (check: ResponseAssertion) => void
  onCapture: () => void
  onFilter: () => void
  onClose: () => void
}) {
  const { equals, exists, type } = checksOf(value)
  const item = ({ label, check }: typeof exists, icon: typeof Equal) => ({
    label: `Check that it ${label}`,
    icon,
    run: () => onCheck(check),
  })
  return (
    <Menu
      label="Check this value"
      header={value.expression}
      x={at.left}
      y={at.bottom + 6}
      above={at.top - 6}
      items={[
        ...(equals ? [item(equals, Equal)] : []),
        item(exists, CircleCheck),
        item(type, Hash),
        { label: "Save it in a variable", icon: Variable, run: onCapture },
        { label: "Filter by its path", icon: Funnel, run: onFilter },
      ]}
      onClose={onClose}
    />
  )
}
