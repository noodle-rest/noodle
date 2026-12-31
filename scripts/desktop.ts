import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import {
  compareStableVersions,
  getReleaseDownloadUrl,
} from "../src/app/commands/updateManifest"

/** What people download. Without "-beta" once the app is no longer one: updates do not read it. */
export const DESKTOP_NAME = "Noodle-Desktop-beta"

// `updater` is what an installed app looks for in desktop.json.
export const desktopTargets = [
  {
    target: "darwin-arm64",
    platform: "macos-arm64",
    triple: "aarch64-apple-darwin",
    updater: "darwin-aarch64",
  },
  {
    target: "darwin-x64",
    platform: "macos-x86_64",
    triple: "x86_64-apple-darwin",
    updater: "darwin-x86_64",
  },
  {
    target: "linux-arm64",
    platform: "linux-arm64",
    triple: "aarch64-unknown-linux-gnu",
    updater: "linux-aarch64",
  },
  {
    target: "linux-x64",
    platform: "linux-x86_64",
    triple: "x86_64-unknown-linux-gnu",
    updater: "linux-x86_64",
  },
  {
    target: "win32-x64",
    platform: "windows-x86_64",
    triple: "x86_64-pc-windows-msvc",
    updater: "windows-x86_64",
  },
] as const

const KINDS = {
  macos: { bundles: "app,dmg", installer: ".dmg", update: ".app.tar.gz" },
  linux: {
    bundles: "deb,rpm,appimage",
    installer: ".AppImage",
    update: ".AppImage",
  },
  windows: { bundles: "nsis", installer: "-setup.exe", update: "-setup.exe" },
}
const kindOf = (platform: string) =>
  KINDS[platform.split("-")[0] as keyof typeof KINDS]

/** The files of one platform: what people install, and what an installed app downloads. */
export function desktopFiles(platform: string) {
  const { installer, update } = kindOf(platform)
  const name = `${DESKTOP_NAME}-${platform}`
  return { installer: name + installer, update: name + update }
}

/** The packages of Linux by their type, which an installed app adds to its platform. */
export function desktopPackages(platform: string): [string, string][] {
  if (!platform.startsWith("linux")) return []
  return ["deb", "rpm"].map((type) => [
    type,
    `${DESKTOP_NAME}-${platform}.${type}`,
  ])
}

/** The file that an installed app reads to find a newer version. */
export function desktopManifest(tag: string, directory: string) {
  if (compareStableVersions(tag, tag) === null)
    throw new Error(`Invalid release tag: ${tag}`)
  const read = (name: string) => {
    const content = readFileSync(join(directory, name))
    if (!content.length) throw new Error(`Empty desktop file: ${name}`)
    return content
  }
  return {
    version: tag.slice(1),
    platforms: Object.fromEntries(
      desktopTargets.flatMap(({ platform, updater }) => {
        const { installer, update } = desktopFiles(platform)
        read(installer)
        const updates = [
          [updater, update] as const,
          ...desktopPackages(platform).map(
            ([type, name]) => [`${updater}-${type}`, name] as const,
          ),
        ]
        return updates.map(([key, name]) => {
          read(name)
          const signature = read(`${name}.sig`).toString().trim()
          return [key, { signature, url: getReleaseDownloadUrl(tag, name) }]
        })
      }),
    ),
  }
}

/** Replaces the published manifest, unless that is of a newer version. */
export function publishDesktopManifest(nextPath: string, currentPath: string) {
  const version = (path: string) =>
    `v${JSON.parse(readFileSync(path, "utf8")).version}`
  if (existsSync(currentPath)) {
    const [current, next] = [version(currentPath), version(nextPath)]
    if ((compareStableVersions(current, next) ?? -1) < 0)
      throw new Error(`Refusing to replace ${current} with ${next}`)
  }
  copyFileSync(nextPath, currentPath)
}

const root = resolve(import.meta.dir, "..")
const gui = join(root, "gui")
const tauri = join(gui, "src-tauri")
/** The public half of the key that signs updates. A release has desktop files once it is there. */
export const UPDATE_KEY_FILE = join(tauri, "updater.pub")

function run(command: string[], cwd: string, env: Record<string, string> = {}) {
  const { exitCode } = Bun.spawnSync(command, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "inherit", "inherit"],
  })
  if (exitCode !== 0)
    throw new Error(`${command.slice(0, 3).join(" ")} failed (${exitCode})`)
}

/** Builds the app of this computer into gui/dist-desktop. The other options go to Tauri. */
function build(options: string[]) {
  const release = options[0] === "--release"
  const target = desktopTargets.find(
    ({ target }) => target === `${process.platform}-${process.arch}`,
  )
  if (!target)
    throw new Error(`No desktop app for ${process.platform} ${process.arch}`)
  const { platform, triple } = target
  const configs: (string | object)[] = ["src-tauri/tauri.bundle.conf.json"]
  if (release) {
    if (!process.env.TAURI_SIGNING_PRIVATE_KEY)
      throw new Error("A release needs TAURI_SIGNING_PRIVATE_KEY")
    configs.push({
      bundle: { createUpdaterArtifacts: true },
      plugins: {
        updater: {
          pubkey: readFileSync(UPDATE_KEY_FILE, "utf8").trim(),
          endpoints: ["https://noodlerest.dev/desktop.json"],
          // Nobody can offer an old build as a new one.
          requireSignedVersion: true,
          // Without questions, it would end a second window with unsaved changes.
          windows: { installMode: "basicUi" },
        },
      },
    })
  }

  const exe = process.platform === "win32" ? ".exe" : ""
  run([process.execPath, "run", "build:bin"], root)
  mkdirSync(join(tauri, "binaries"), { recursive: true })
  copyFileSync(
    join(root, `noodle${exe}`),
    join(tauri, "binaries", `noodle-cli-${triple}${exe}`),
  )

  const env: Record<string, string> = {}
  let tools: string | undefined
  if (process.platform === "linux") {
    // The tools of an AppImage change every program in it, which cuts off the
    // code that Bun puts at the end of noodle.
    tools = mkdtempSync(join(tmpdir(), "noodle-desktop-"))
    env.PATCHELF = join(tools, "patchelf")
    env.NO_STRIP = "true"
    writeFileSync(
      env.PATCHELF,
      `#!/bin/sh\nfor a; do case "$a" in */noodle-cli) exit 0;; esac; done\nexec ${Bun.which("patchelf") ?? "patchelf"} "$@"\n`,
    )
    chmodSync(env.PATCHELF, 0o755)
  }
  const bundles = join(tauri, "target", "release", "bundle")
  rmSync(bundles, { recursive: true, force: true })
  try {
    run(
      [
        process.execPath,
        "run",
        "tauri",
        "build",
        "--bundles",
        kindOf(platform).bundles,
        ...configs.flatMap((config) => [
          "--config",
          typeof config === "string" ? config : JSON.stringify(config),
        ]),
        ...options.slice(release ? 1 : 0),
      ],
      gui,
      env,
    )
  } finally {
    if (tools) rmSync(tools, { recursive: true, force: true })
  }

  const output = join(gui, "dist-desktop")
  rmSync(output, { recursive: true, force: true })
  mkdirSync(output)
  // The tools of an AppImage, which are some themselves, are there too.
  const built = readdirSync(bundles, { recursive: true })
    .map(String)
    .filter((file) => /^[^\\/]+[\\/]Noodle[^\\/]*$/.test(file))
  const keep = (ending: string, name: string) => {
    const found = built.filter((file) => file.endsWith(ending))
    if (found.length !== 1)
      throw new Error(`Expected one *${ending}, found ${found.length}`)
    copyFileSync(join(bundles, found[0]!), join(output, name))
  }
  const { installer, update } = kindOf(platform)
  const files = desktopFiles(platform)
  keep(installer, files.installer)
  if (release) {
    if (update !== installer) keep(update, files.update)
    keep(`${update}.sig`, `${files.update}.sig`)
  }
  for (const [type, name] of desktopPackages(platform)) {
    keep(`.${type}`, name)
    if (release) keep(`.${type}.sig`, `${name}.sig`)
  }
  console.log(`Built ${readdirSync(output).join(", ")} in ${output}`)
}

if (import.meta.main) {
  const [command, ...args] = process.argv.slice(2)
  if (command === "build") build(args)
  else if (command === "manifest" && args.length === 3)
    writeFileSync(
      args[2]!,
      `${JSON.stringify(desktopManifest(args[0]!, args[1]!), null, 2)}\n`,
    )
  else if (command === "publish" && args.length === 2)
    publishDesktopManifest(args[0]!, args[1]!)
  else
    throw new Error(
      "Usage: desktop.ts build [--release] | manifest <tag> <directory> <output> | publish <next> <current>",
    )
}
