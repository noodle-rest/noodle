// Apart from importSource.ts, because the desktop app uses it too.
export function isImportUrl(source: string): boolean {
  return /^https?:\/\//i.test(source)
}
