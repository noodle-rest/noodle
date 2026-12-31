import { chmod, link, mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { delimiter, dirname, join, resolve } from "node:path"
import { isBundledCli, isHomebrewInstall } from "./app/commands/updateDetect"

export interface CliInstall {
  path: string
  /** Undefined when an earlier noodle does not say it. */
  version?: string
  homebrew: boolean
  /** Whether this call installed it. */
  installed: boolean
  /** Whether a new terminal finds it. */
  onPath: boolean
}

export interface CliInstallOptions {
  execPath?: string
  home?: string
  platform?: string
  env?: Record<string, string | undefined>
  /** The PATH of a terminal, which an app that starts from the desktop does not get. */
  terminalPath?: () => Promise<string>
  /** Where others install it, also when the PATH does not have it. */
  otherFolders?: string[]
  addToPath?: (folder: string) => Promise<void>
}

const HOMEBREW_FOLDERS = [
  "/opt/homebrew/bin",
  "/usr/local/bin",
  "/home/linuxbrew/.linuxbrew/bin",
]

async function output(command: string[], timeout: number, env = process.env) {
  const child = Bun.spawn(command, {
    env,
    stdin: "ignore",
    stdout: "pipe",
    stderr: "ignore",
    windowsHide: true,
  })
  let timer: Timer | undefined
  try {
    return await Promise.race([
      new Response(child.stdout)
        .text()
        .then(async (text) => ({ text, ok: (await child.exited) === 0 })),
      // Not the timeout of Bun: what a shell leaves running keeps its output open.
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          child.kill("SIGKILL")
          reject(new Error(`${command[0]} did not answer`))
        }, timeout)
      }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

/** Asks the shell of the user, because only its own files say what a terminal gets. */
export async function shellPath(
  env: Record<string, string | undefined>,
  timeout = 5000,
) {
  const own = env.PATH ?? env.Path ?? ""
  if (process.platform === "win32" || !env.SHELL) return own
  try {
    const { text } = await output(
      [env.SHELL, "-ilc", `printf '\\nNOODLE_PATH=%s\\n' "$PATH"`],
      timeout,
      env as NodeJS.ProcessEnv,
    )
    return /^NOODLE_PATH=(.*)$/m.exec(text)?.[1] ?? own
  } catch {
    return own
  }
}

/** Adds a folder to the PATH of the user, like install.ps1. */
async function addToWindowsPath(folder: string) {
  const script = `
$ErrorActionPreference = "Stop"
$folder = $env:NOODLE_PATH_FOLDER
$key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey("Environment")
$path = $key.GetValue("Path", "", [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames)
$entries = @($path -split ";" | Where-Object { $_ })
if (-not ($entries | Where-Object { $_.TrimEnd("\\") -ieq $folder.TrimEnd("\\") })) {
  $key.SetValue("Path", ((@($entries) + $folder) -join ";"), [Microsoft.Win32.RegistryValueKind]::ExpandString)
  # Setting any variable tells the running programs that the environment changed.
  $name = "NOODLE_PATH_REFRESH_$([Guid]::NewGuid().ToString('N'))"
  [Environment]::SetEnvironmentVariable($name, "1", "User")
  [Environment]::SetEnvironmentVariable($name, $null, "User")
}
$key.Dispose()`
  const { ok } = await output(
    [
      "powershell.exe",
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      Buffer.from(script, "utf16le").toString("base64"),
    ],
    30_000,
    { ...process.env, NOODLE_PATH_FOLDER: folder },
  )
  if (!ok) throw new Error(`Add ${folder} to your PATH to use noodle`)
}

/**
 * Installs the CLI that comes with the desktop app as `noodle`, where the install
 * scripts put it, so that it then updates itself. Never replaces another one.
 */
export async function installCli({
  execPath = process.execPath,
  home = homedir(),
  platform = process.platform,
  env = process.env,
  terminalPath = () => shellPath(env),
  otherFolders = platform === "win32" ? [] : HOMEBREW_FOLDERS,
  addToPath = addToWindowsPath,
}: CliInstallOptions = {}): Promise<CliInstall> {
  if (!isBundledCli(execPath))
    throw new Error("Only the installed desktop app can install noodle")
  const windows = platform === "win32"
  const folder = windows
    ? join(
        env.LOCALAPPDATA ?? join(home, "AppData", "Local"),
        "Programs",
        "Noodle",
      )
    : join(home, ".local", "bin")
  const path = await terminalPath()
  // An entry can end in a slash, and Windows ignores case.
  const plain = (name: string) =>
    windows ? resolve(name).toLowerCase() : resolve(name)
  const has = (name: string) =>
    path.split(delimiter).map(plain).includes(plain(name))
  const found = Bun.which("noodle", {
    PATH: [path, folder, ...otherFolders].join(delimiter),
  })
  if (found) {
    // Also after an earlier try could not do it, or this app started before it.
    const added = windows && dirname(found) === folder && !has(folder)
    if (added) await addToPath(folder)
    const version = await output([found, "--version"], 10_000).catch(() => null)
    return {
      path: found,
      version: version?.ok ? version.text.trim() || undefined : undefined,
      homebrew: isHomebrewInstall(found),
      installed: false,
      onPath: added || has(dirname(found)),
    }
  }

  const target = join(folder, windows ? "noodle.exe" : "noodle")
  const staged = join(folder, `.noodle-install-${crypto.randomUUID()}`)
  await mkdir(folder, { recursive: true })
  try {
    // Only the bytes: a copy would keep the mark of a downloaded app, which macOS blocks.
    await writeFile(staged, await readFile(execPath), { flag: "wx" })
    await chmod(staged, 0o755)
    // Fails when there is something, where a rename would replace it.
    await link(staged, target)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST")
      throw new Error(`${target} already exists and is not noodle`, {
        cause: error,
      })
    throw error
  } finally {
    await rm(staged, { force: true })
  }
  if (windows && !has(folder)) await addToPath(folder)
  return {
    path: target,
    version: (await output([target, "--version"], 30_000)).text.trim(),
    homebrew: false,
    installed: true,
    onPath: windows || has(folder),
  }
}
