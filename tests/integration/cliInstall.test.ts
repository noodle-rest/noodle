import { afterEach, beforeEach, describe, expect, it } from "bun:test"
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { delimiter, join } from "node:path"
import {
  installCli,
  shellPath,
  type CliInstallOptions,
} from "../../src/cliInstall"

// Stand-ins for the binary are shell scripts, which Windows does not run.
describe.skipIf(process.platform === "win32")("installCli", () => {
  let home: string
  let bundled: string
  let folder: string
  const script = (version: string) => `#!/bin/sh\necho ${version}\n`
  const install = (options: CliInstallOptions = {}) =>
    installCli({
      execPath: bundled,
      home,
      terminalPath: async () => "/usr/bin:/bin",
      otherFolders: [],
      ...options,
    })

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), "noodle-cli-install-"))
    folder = join(home, ".local", "bin")
    bundled = join(home, "noodle-cli")
    await writeFile(bundled, script("1.2.3"), { mode: 0o755 })
  })
  afterEach(() => rm(home, { recursive: true, force: true }))

  it("copies the CLI of the app and says when the PATH lacks its folder", async () => {
    expect(await install()).toEqual({
      path: join(folder, "noodle"),
      version: "1.2.3",
      homebrew: false,
      installed: true,
      onPath: false,
    })
    // Nothing of the copy stays behind.
    expect(await readdir(folder)).toEqual(["noodle"])
  })

  it("leaves an installed noodle as it is, wherever it is", async () => {
    await install()
    await writeFile(bundled, script("9.9.9"))
    expect(await install()).toMatchObject({
      installed: false,
      version: "1.2.3",
      onPath: false,
    })

    await rm(folder, { recursive: true })
    const other = join(home, "tools")
    await mkdir(other)
    await writeFile(join(other, "noodle"), script("1.0.0"), { mode: 0o755 })
    const found = { path: join(other, "noodle"), version: "1.0.0" }
    expect(
      await install({ terminalPath: async () => `/bin${delimiter}${other}` }),
    ).toMatchObject({ ...found, installed: false, onPath: true })
    // The same folder, as some shells write it.
    expect(
      await install({ terminalPath: async () => `/bin${delimiter}${other}/` }),
    ).toMatchObject({ ...found, onPath: true })
    expect(await install({ otherFolders: [other] })).toMatchObject({
      ...found,
      installed: false,
      onPath: false,
    })
    expect(await readdir(join(home, ".local"))).toEqual([])
  })

  it("reads the PATH from the shell of the user", async () => {
    const shell = join(home, "shell")
    await writeFile(
      shell,
      `#!/bin/sh\necho Welcome\nPATH="$PATH:${folder}"\neval "$2"\n`,
      { mode: 0o755 },
    )
    expect(
      await install({
        terminalPath: undefined,
        env: { PATH: "/usr/bin:/bin", SHELL: shell },
      }),
    ).toMatchObject({ installed: true, onPath: true })
  })

  it("does not wait for what the shell leaves running", async () => {
    const shell = join(home, "shell")
    await writeFile(shell, "#!/bin/sh\n/bin/sleep 20 &\n/bin/sleep 20\n", {
      mode: 0o755,
    })
    const start = performance.now()
    expect(await shellPath({ PATH: "/own", SHELL: shell }, 200)).toBe("/own")
    expect(performance.now() - start).toBeLessThan(10_000)
  })

  it("adds the folder to the PATH of Windows, also on a second try", async () => {
    const windows = join(home, "Programs", "Noodle")
    const added: string[] = []
    const run = () =>
      install({
        platform: "win32",
        env: { LOCALAPPDATA: home },
        addToPath: async (folder) => void added.push(folder),
      })
    expect(await run()).toMatchObject({
      path: join(windows, "noodle.exe"),
      installed: true,
      onPath: true,
    })
    // This system looks for the name without .exe.
    await writeFile(join(windows, "noodle"), script("1.2.3"), { mode: 0o755 })
    expect(await run()).toMatchObject({ installed: false, onPath: true })
    expect(added).toEqual([windows, windows])
  })

  it("never replaces another file with that name", async () => {
    await mkdir(folder, { recursive: true })
    await writeFile(join(folder, "noodle"), "mine")
    await expect(install()).rejects.toThrow("already exists")
    expect(await readFile(join(folder, "noodle"), "utf8")).toBe("mine")
    expect(await readdir(folder)).toEqual(["noodle"])
  })

  it("works only from the desktop app", async () => {
    await expect(install({ execPath: "/usr/bin/bun" })).rejects.toThrow(
      "desktop app",
    )
  })
})
