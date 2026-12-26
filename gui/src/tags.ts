/** Adds the tags in `text`, separated by commas, once each. */
export const addTags = (tags: string[], text: string) => [
  ...new Set([
    ...tags,
    ...text
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean),
  ]),
]
