export function HeaderTable({
  title,
  titleHidden,
  headers,
}: {
  title: string
  titleHidden?: boolean
  headers: { key: string; value: string }[]
}) {
  return (
    <table aria-label={title}>
      {!titleHidden && (
        <caption>
          {title}
          {headers.length > 0 && <small>{headers.length}</small>}
        </caption>
      )}
      <tbody>
        {headers.map(({ key, value }, index) => (
          // Two cookies can have the same name.
          <tr key={index}>
            <th scope="row">{key}</th>
            <td>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export interface Group {
  title: string
  headers: { key: string; value: string }[]
}

/** The same tables as text, without the empty ones. */
export const tableText = (groups: Group[], separator = ": ") =>
  groups
    .filter(({ headers }) => headers.length)
    .map(({ title, headers }) =>
      [
        title,
        ...headers.map(({ key, value }) => `${key}${separator}${value}`),
      ].join("\n"),
    )
    .join("\n\n")

export const pairs = (headers: Record<string, string>) =>
  Object.entries(headers).map(([key, value]) => ({ key, value }))
