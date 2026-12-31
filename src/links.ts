/** The pages about Noodle that the About of both apps opens. */
export const LINKS = {
  GitHub: "https://github.com/noodle-rest/noodle",
  Releases: "https://github.com/noodle-rest/noodle/releases",
  Website: "https://noodlerest.dev/",
  Docs: "https://noodlerest.dev/docs/",
}
export type LinkName = keyof typeof LINKS

/** The post about a release. noodle-site has one for each, always at such an address. */
export const newsUrl = (version: string) =>
  `https://noodlerest.dev/blog/noodle-${version.replaceAll(".", "-")}/`
