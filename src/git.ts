import { spawnSync } from "node:child_process"

/** Whether the last commit has another version of a request, or none. */
export type GitChange = "changed" | "new"

/** Where Git is on a Mac when the window did not start from a shell. */
const MORE_PATHS = "/opt/homebrew/bin:/usr/local/bin"

/** Never the stand-in of macOS, which asks to install the developer tools. */
function findGit() {
  const git = Bun.which("git", {
    PATH: `${process.env.PATH ?? ""}${process.platform === "win32" ? "" : `:${MORE_PATHS}`}`,
  })
  return git === "/usr/bin/git" &&
    process.platform === "darwin" &&
    spawnSync("/usr/bin/xcode-select", ["-p"]).status !== 0
    ? Bun.which("git", { PATH: MORE_PATHS })
    : git
}

/** What Git writes, or null when it fails: without a repository, commit, or Git. */
async function git(
  dir: string,
  args: string[],
  /** Settings that win over those of the repository. */
  settings: [name: string, value: string][] = [],
): Promise<string | null> {
  const command = findGit()
  if (!command) return null
  // Those of a hook that started noodle are about another repository.
  const env: Record<string, string | undefined> = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
  )
  // A repository without all of its objects would download them, with a program that
  // it names.
  Object.assign(env, { GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "none" })
  // Not with -c, which would end a name at its first "=".
  env.GIT_CONFIG_COUNT = String(settings.length)
  for (const [at, [name, value]] of settings.entries())
    Object.assign(env, {
      [`GIT_CONFIG_KEY_${at}`]: name,
      [`GIT_CONFIG_VALUE_${at}`]: value,
    })
  const child = Bun.spawn(
    [
      command,
      // It only reads, also while the user commits.
      "--no-optional-locks",
      // The settings of a repository can name a program for this.
      ...["-c", "core.fsmonitor=false"],
      // A folder that a clone brought can look like a repository, with such settings.
      ...["-c", "safe.bareRepository=explicit"],
      ...["-C", dir],
      ...args,
    ],
    { env, stdin: "ignore", stderr: "ignore", timeout: 20_000 },
  )
  const text = await new Response(child.stdout).text()
  return (await child.exited) === 0 ? text : null
}

/** Reads `git status --porcelain -z`, whose paths start at the root of the repository. */
export function parseChanges(status: string, prefix: string) {
  // Without a prototype, so that a request can be named "__proto__".
  const changes: Record<string, GitChange> = Object.create(null)
  for (const line of status.split("\0")) {
    const path = line.slice(3)
    if (!path.startsWith(prefix) || !path.endsWith(".yml")) continue
    const id = path.slice(prefix.length, -".yml".length)
    // A file that Git forgot and found again has two lines.
    if (changes[id] !== "changed")
      changes[id] = /^(\?\?|A)/.test(line) ? "new" : "changed"
  }
  return changes
}

/** The requests of a collection that differ from the last commit, by their ID. */
export async function gitChanges(
  dir: string,
): Promise<Record<string, GitChange>> {
  // The repository can start in a folder above.
  const prefix = await git(dir, ["rev-parse", "--show-prefix"])
  if (prefix === null) return {}
  // Filters are programs too. Without them, a request in Git LFS can look changed.
  const filters = await git(dir, [
    ...["config", "-z", "--name-only", "--get-regexp", "^filter\\."],
  ])
  const status = await git(
    dir,
    [
      ...["status", "--porcelain", "-z", "--untracked-files=all"],
      ...["--no-renames", "--ignore-submodules=all", "--", "."],
    ],
    (filters ?? "")
      .split("\0")
      .filter(Boolean)
      .map((name) => [name, name.endsWith(".required") ? "false" : ""]),
  )
  return parseChanges(status ?? "", prefix.replace(/\r?\n$/, ""))
}

/** The text of a file in the last commit, or null when it is not in it. */
export const committedText = (dir: string, file: string) =>
  git(dir, ["cat-file", "blob", `HEAD:./${file}`])
