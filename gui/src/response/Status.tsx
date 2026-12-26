export const statusClass = (status: number | null) =>
  status === null ? "" : `s${Math.floor(status / 100)}`

export function Status({ code, text = "" }: { code: number; text?: string }) {
  return (
    <strong className={statusClass(code)}>
      {code} {text}
    </strong>
  )
}
