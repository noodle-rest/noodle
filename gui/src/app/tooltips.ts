/** Inside an editor it is `data-tip`, because CodeMirror puts a changed `title` back. */
const TIP = "[title]:not(iframe, .cm-content *), [data-tip]"
/** An icon needs its name soon. What has a text already says what it is. */
const ICON_DELAY = 500
const TEXT_DELAY = 900
/** From one icon to the next, the tooltip is there at once. */
const WARM = 300
const GAP = 6

/** Without a text, or with only the key beside it. */
const isIcon = (element: Element) =>
  [...element.querySelectorAll("kbd")]
    .reduce(
      (text, kbd) => text.replace(kbd.textContent, ""),
      element.textContent,
    )
    .trim() === ""

/**
 * Shows every `title` as a tooltip of the app, which is faster than that of the
 * system and the same everywhere. An icon also shows it for the keyboard.
 */
export function showTooltips() {
  const tip = document.createElement("div")
  tip.className = "tooltip"
  tip.role = "tooltip"
  // Above an open dialog too.
  tip.popover = "manual"
  document.body.append(tip)

  let current: Element | undefined
  let pointerX: number | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let hiddenAt = -WARM
  /** Not `:focus-visible`, which WebKit often leaves out when the app moves the focus. */
  let byKey = false
  /** The titles that are empty for now, so that the system does not show them too. */
  const held = new Map<Element, { title: string; named: boolean }>()

  const textOf = (element: Element) =>
    held.get(element)?.title ?? element.getAttribute("data-tip") ?? ""

  function hold(element: Element, title: string) {
    // The title was also its name for a screen reader.
    const named =
      held.get(element)?.named ??
      (isIcon(element) && !element.hasAttribute("aria-label"))
    held.set(element, { title, named })
    element.setAttribute("title", "")
    if (named) element.setAttribute("aria-label", title)
  }

  function hide() {
    clearTimeout(timer)
    if (!tip.matches(":popover-open")) return
    tip.hidePopover()
    hiddenAt = performance.now()
  }

  function leave() {
    hide()
    readChanges(changes.takeRecords())
    for (const [element, { title, named }] of held) {
      element.setAttribute("title", title)
      if (named) element.removeAttribute("aria-label")
    }
    held.clear()
    changes.disconnect()
    current = undefined
  }

  /** What React changes meanwhile, such as "Copied", is the new title. */
  function readChanges(records: MutationRecord[]) {
    for (const element of new Set(records.map(({ target }) => target))) {
      const title = (element as Element).getAttribute("title")
      const before = held.get(element as Element)
      if (!before || title === "") continue
      if (title !== null) hold(element as Element, title)
      else {
        if (before.named) (element as Element).removeAttribute("aria-label")
        held.delete(element as Element)
      }
      if (element === current && tip.matches(":popover-open")) show()
    }
  }
  const changes = new MutationObserver(readChanges)

  function show() {
    const text = current?.isConnected && textOf(current)
    if (!text) return hide()
    // A label and its key, as `withKey` joins them. The key is only for who hides the shortcuts.
    const [, label = text, key] = /^(.+) {2}(\S+)$/.exec(text) ?? []
    tip.replaceChildren(label)
    if (key && document.documentElement.classList.contains("no-shortcuts")) {
      const kbd = document.createElement("kbd")
      kbd.textContent = key
      tip.append(kbd)
    }
    if (!tip.matches(":popover-open")) tip.showPopover()
    const at = current!.getBoundingClientRect()
    const { width, height } = tip.getBoundingClientRect()
    const middle = pointerX ?? at.left + at.width / 2
    const below = at.bottom + GAP
    const top =
      below + height + GAP > innerHeight ? at.top - GAP - height : below
    const inside = (place: number, size: number, space: number) =>
      Math.max(GAP, Math.min(place, space - size - GAP))
    tip.style.left = `${inside(middle - width / 2, width, innerWidth)}px`
    tip.style.top = `${inside(top, height, innerHeight)}px`
  }

  function enter(element: Element, x?: number) {
    leave()
    current = element
    // The titles around it too, because the system would show the next one.
    for (
      let next: Element | null | undefined = element;
      next;
      next = next.parentElement?.closest(TIP)
    ) {
      const title = next.getAttribute("title")
      if (!title) continue
      changes.observe(next, { attributeFilter: ["title"] })
      hold(next, title)
    }
    const icon = isIcon(element)
    pointerX = icon ? undefined : x
    const warm = icon && performance.now() - hiddenAt < WARM
    timer = setTimeout(show, warm ? 0 : icon ? ICON_DELAY : TEXT_DELAY)
  }

  document.addEventListener(
    "pointerover",
    ({ target, clientX, buttons, pointerType }) => {
      const element = (target as Element).closest(TIP)
      if (element === current) return
      if (element && !buttons && pointerType !== "touch")
        enter(element, clientX)
      else leave()
    },
  )
  document.addEventListener("pointermove", ({ clientX }) => {
    if (pointerX !== undefined) pointerX = clientX
  })
  document.documentElement.addEventListener("pointerleave", leave)
  document.addEventListener("focusin", ({ target }) => {
    const element = target as Element
    if (
      element !== current &&
      byKey &&
      element.matches(`button:is(${TIP})`) &&
      isIcon(element)
    )
      enter(element)
  })
  // In the capture phase, so before a key moves the focus to the next icon.
  for (const type of ["pointerdown", "keydown", "wheel", "blur"])
    addEventListener(
      type,
      ({ target }) => {
        if (type !== "blur") byKey = type === "keydown"
        else if (target === current) return leave()
        hide()
      },
      { capture: true, passive: true },
    )
  // Not when a stream scrolls behind the button.
  document.addEventListener(
    "scroll",
    ({ target }) => (target as Node).contains(current ?? null) && hide(),
    true,
  )
}
