import type { CliInstall } from "../../../src/cliInstall"

/** What the app says after it looked for noodle, and maybe installed it. */
export function cliNotice(
  { path, version, homebrew, installed, onPath }: CliInstall,
  fromHome: (path: string) => string,
): string {
  const name = ["noodle", version].filter(Boolean).join(" ")
  const folder = fromHome(path.replace(/[/\\][^/\\]*$/, ""))
  const done = installed
    ? `Installed ${name} in ${folder}.`
    : `${name} is already installed ${homebrew ? "with Homebrew" : `in ${folder}`}.`
  if (!onPath)
    return `${done} To use it in a terminal, add that folder to your PATH: export PATH="${folder.replace(/^~/, "$HOME")}:$PATH"`
  return installed ? `${done} Open a new terminal to use it.` : done
}
