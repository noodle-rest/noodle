/** What can be edited, also inside of what cannot be selected. */
const EDITABLE = 'input, textarea, [contenteditable="true"]'

/**
 * Lets the mouse select only the text that it was pressed on. When it moves one
 * pixel during a click beside a text, WebKit else selects the nearest field.
 */
export function keepSelectionInText() {
  let pressed: Element | undefined
  const release = () => (pressed = undefined)
  addEventListener(
    "pointerdown",
    ({ target }) => (pressed = target as Element),
    true,
  )
  addEventListener("pointerup", release, true)
  addEventListener("pointercancel", release, true)
  addEventListener(
    "selectstart",
    (event) => {
      if (
        pressed &&
        !pressed.closest(EDITABLE) &&
        getComputedStyle(pressed).webkitUserSelect === "none"
      )
        event.preventDefault()
    },
    true,
  )
}
