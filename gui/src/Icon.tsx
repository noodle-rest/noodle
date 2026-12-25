const ICONS = {
  commands: "m3 4.5 3.5 3.5L3 11.5M8.5 11.5H13",
  search: "M11.5 7a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0ZM10.5 10.5 14 14",
  plus: "M8 3.5v9M3.5 8h9",
  folder:
    "M2 4.5A1.5 1.5 0 0 1 3.5 3h2.7l1.5 2h4.8A1.5 1.5 0 0 1 14 6.5v5a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5zM8 7.5v3M6.5 9h3",
  more: "M3.5 8h.01M8 8h.01M12.5 8h.01",
  columns:
    "M3.5 3h9A1.5 1.5 0 0 1 14 4.5v7a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5v-7A1.5 1.5 0 0 1 3.5 3ZM8 3v10",
  rows: "M3.5 3h9A1.5 1.5 0 0 1 14 4.5v7a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5v-7A1.5 1.5 0 0 1 3.5 3ZM2 8h12",
  send: "M14 2 7 9M14 2 9.5 14 7 9 2 6.5z",
  copy: "M7 5.5h5A1.5 1.5 0 0 1 13.5 7v5a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 12V7A1.5 1.5 0 0 1 7 5.5ZM10.5 5.5V4A1.5 1.5 0 0 0 9 2.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5",
  check: "m3.5 8.5 3 3 6-7",
  down: "m4.5 6.5 3.5 3.5 3.5-3.5",
  close: "m4.5 4.5 7 7M11.5 4.5l-7 7",
  alert: "M8 2.5 14 13H2zM8 6.5v3M8 11.2h.01",
}

export function Icon({
  name,
  size = 16,
}: {
  name: keyof typeof ICONS
  size?: number
}) {
  return (
    <svg
      className="icon"
      data-icon={name}
      aria-hidden
      width={size}
      height={size}
      viewBox="0 0 16 16"
    >
      <path d={ICONS[name]} />
    </svg>
  )
}
