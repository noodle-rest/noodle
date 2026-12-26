/** "31B" as "31 B": without the space, the B looks like an 8. */
export const spaced = (text: string) =>
  text.replace(/(\d)([KM]?B|ms)/g, "$1 $2").replace("→", " → ")
