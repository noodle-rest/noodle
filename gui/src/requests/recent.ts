/** How many requests the group has, with the open one. */
const LIMIT = 5

/**
 * The last used requests before all others, for the list that finds one. The one before
 * the open one is selected at first, so that the same keys go back and forth.
 */
export function recentFirst<T extends { id: string }>(
  requests: T[],
  /** The IDs, the newest one first. */
  recent: string[],
  openId: string | null,
): { request: T; group?: string; first?: boolean }[] {
  const byId = new Map(requests.map((request) => [request.id, request]))
  const open = openId === null ? undefined : byId.get(openId)
  const last = recent.flatMap((id) =>
    id === openId ? [] : (byId.get(id) ?? []),
  )
  if (!last.length) return requests.map((request) => ({ request }))
  const group = open
    ? [...last.slice(0, LIMIT - 1), open]
    : last.slice(0, LIMIT)
  const shown = new Set(group)
  const others = requests.filter((request) => !shown.has(request))
  return [
    ...group.map((request, at) => ({
      request,
      ...(at === 0 && { group: "Recent", first: true }),
    })),
    ...others.map((request, at) => ({
      request,
      ...(at === 0 && { group: "All requests" }),
    })),
  ]
}
