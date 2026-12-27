/** A time as people read it: 431 ms, 1.24 s, 24.1 s, or 4.2 min. */
export function elapsed(ms: number): string {
  if (Math.round(ms) < 1000) return `${Math.round(ms)} ms`
  if (ms < 9995) return `${(ms / 1000).toFixed(2)} s`
  if (ms < 59_950) return `${(ms / 1000).toFixed(1)} s`
  return `${(ms / 60_000).toFixed(1)} min`
}

/** "31B" as "31 B": without the space, the B looks like an 8. */
export const spaced = (text: string) =>
  text.replace(/(\d)([KM]?B|ms)/g, "$1 $2").replace("→", " → ")
