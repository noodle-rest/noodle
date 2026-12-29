import { useLayoutEffect, type RefObject } from "react"

/**
 * Fades an element out after React removes it. Only a copy without life stays on
 * the screen, so the focus and the keys never wait for it.
 */
export function useExit(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(
    () => () => {
      const element = ref.current
      if (!element?.offsetWidth) return
      const { left, top } = element.getBoundingClientRect()
      const nodes = [element, ...element.querySelectorAll<HTMLElement>("*")]
      const scrolled = nodes.map((node) => node.scrollTop)
      const copy = element.cloneNode(true) as HTMLElement
      const copies = [copy, ...copy.querySelectorAll<HTMLElement>("*")]
      for (const [i, node] of copies.entries()) {
        node.removeAttribute("id")
        if (node instanceof HTMLInputElement)
          node.value = (nodes[i] as HTMLInputElement).value
      }
      copy.removeAttribute("open")
      copy.removeAttribute("role")
      copy.inert = true
      copy.ariaHidden = "true"
      // In the top layer, because it can be above a dialog that stays.
      copy.popover = "manual"
      copy.classList.add("leaving")
      Object.assign(copy.style, {
        inset: `${top}px auto auto ${left}px`,
        width: `${element.offsetWidth}px`,
        height: `${element.offsetHeight}px`,
        margin: "0",
      })
      // It may close before it is fully there.
      copy.style.setProperty("--from", getComputedStyle(element).opacity)
      document.body.append(copy)
      copy.showPopover()
      for (const [i, y] of scrolled.entries()) if (y) copies[i]!.scrollTop = y
      void Promise.allSettled(
        copy.getAnimations().map(({ finished }) => finished),
      ).then(() => copy.remove())
    },
    [],
  )
}
