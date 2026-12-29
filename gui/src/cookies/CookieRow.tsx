import type { ComponentProps } from "react"

/** A cookie of the jar, in two lines. */
export function CookieRow({
  name,
  value,
  details,
  children,
  ...props
}: {
  name: string
  value: string
  details: string
} & Omit<ComponentProps<"li">, "value">) {
  return (
    <li {...props} className="cookie">
      <strong>{name}</strong>
      <div>
        <code>{value}</code>
        <small>{details}</small>
      </div>
      {children}
    </li>
  )
}
