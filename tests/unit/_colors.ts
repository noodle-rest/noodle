import type { Theme } from "../../src/ui/theme-data"

export function contrastRatio(a: string, b: string): number {
  const luminance = (hex: string) => {
    const [r, g, b] = hex
      .match(/[0-9a-f]{2}/gi)!
      .map((channel) => parseInt(channel, 16) / 255)
      .map((channel) =>
        channel <= 0.03928
          ? channel / 12.92
          : ((channel + 0.055) / 1.055) ** 2.4,
      )
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
  }
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light! + 0.05) / (dark! + 0.05)
}

/** How different two colors look: their distance in Oklab, times 100. */
export function difference(a: string, b: string) {
  const oklab = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((at) => {
      const c = parseInt(hex.slice(at, at + 2), 16) / 255
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    }) as [number, number, number]
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ]
  }
  const other = oklab(b)
  return 100 * Math.hypot(...oklab(a).map((value, i) => value - other[i]!))
}

/** The selected row of the desktop app: --selected in gui/src/styles/base.css. */
export function selectedRow({
  text,
  background,
}: Pick<Theme, "text" | "background">) {
  const channel = (hex: string, at: number) =>
    parseInt(hex.slice(at, at + 2), 16)
  return `#${[1, 3, 5]
    .map((at) =>
      Math.round(channel(text, at) * 0.1 + channel(background, at) * 0.9)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`
}
