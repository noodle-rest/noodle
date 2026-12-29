/** A ring that turns while something runs, around an X that says what a click does. */
export function CancelIcon() {
  return (
    <svg
      className="lucide"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      aria-hidden
    >
      <path className="ring" d="M21 12a9 9 0 1 1-6.219-8.56" />
      <path d="m14.5 9.5-5 5m0-5 5 5" />
    </svg>
  )
}

/** Only the ring, without a button to stop it. */
export function BusyIcon({ size, label }: { size: number; label?: string }) {
  return (
    <svg
      className="busy"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      role={label && "img"}
      aria-label={label}
      aria-hidden={!label}
    >
      <path className="ring" d="M21 12a9 9 0 1 1-6.219-8.56" />
    </svg>
  )
}
