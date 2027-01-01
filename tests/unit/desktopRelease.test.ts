import { afterEach, beforeEach, describe, expect, it } from "bun:test"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { load } from "js-yaml"
import {
  desktopFiles,
  desktopManifest,
  desktopPackages,
  desktopTargets,
  publishDesktopManifest,
} from "../../scripts/desktop"
import { releaseTargets } from "../../scripts/release-artifacts"

interface Job {
  needs?: string[]
  if?: string
  with?: Record<string, unknown>
  secrets?: Record<string, string>
  strategy?: { matrix: { include: { platform: string }[] } }
  steps?: {
    name?: string
    uses?: string
    run?: string
    with?: object
    env?: Record<string, string>
  }[]
}
const workflow = (name: string) =>
  load(
    readFileSync(
      resolve(import.meta.dir, "../../.github/workflows", name),
      "utf8",
    ),
  ) as {
    name: string
    on: Record<string, unknown>
    jobs: Record<string, Job>
  }

describe("desktop workflows", () => {
  const desktop = workflow("desktop.yml")
  const release = workflow("release.yml")

  it("builds every platform with pinned actions and without credentials", () => {
    const { strategy } = desktop.jobs.build!
    const steps = Object.values(desktop.jobs).flatMap(({ steps }) => steps!)
    expect(strategy!.matrix.include.map(({ platform }) => platform)).toEqual(
      desktopTargets.map(({ platform }) => platform),
    )
    for (const step of steps) {
      if (step.uses) expect(step.uses).toMatch(/@[a-f0-9]{40}$/)
      if (step.uses?.startsWith("actions/checkout@"))
        expect(step.with).toMatchObject({ "persist-credentials": false })
      if (step.uses?.startsWith("oven-sh/setup-bun@"))
        expect(step.with).toEqual({ "bun-version": "1.5.0" })
    }
  })

  it("gives the key that signs updates only to a release", () => {
    const text = JSON.stringify(desktop.jobs)
    const { env } = desktop.jobs.build!.steps!.find(
      ({ name }) => name === "Build the installer",
    )!
    expect(text.match(/secrets\./g)).toHaveLength(2)
    for (const value of Object.values(env!))
      expect(value).toMatch(
        /^\$\{\{ inputs\.release && secrets\.\w+ \|\| '' \}\}$/,
      )
  })

  it("adds the app to the draft, but never keeps the CLI from its release", () => {
    expect(release.jobs.desktop!.if).toContain(
      "needs.validate-release.outputs.desktop == 'true'",
    )
    expect(release.jobs.desktop!.with).toMatchObject({ release: true })
    const { needs, if: condition } = release.jobs.undraft!
    expect(needs).toContain("desktop-assets")
    expect(condition).toContain("!cancelled()")
    // It waits only for a machine, and not at the last try.
    expect(condition!.match(/needs\.desktop[^ ]*/g)).toEqual([
      "needs.desktop-machine.outputs.waits",
    ])
    expect(release.jobs["desktop-machine"]!.if).toContain(
      "github.run_attempt < 5",
    )
    expect(workflow("retry.yml").jobs.retry!.if).toContain("run_attempt < 5")
  })

  it("tries every workflow that needs a rare machine again", () => {
    const { workflow_run } = workflow("retry.yml").on as {
      workflow_run: { workflows: string[] }
    }
    expect(workflow_run.workflows).toEqual(
      ["ci.yml", "gui.yml", "desktop.yml", "release.yml"].map(
        (name) => workflow(name).name,
      ),
    )
  })

  it.skipIf(!Bun.which("jq"))(
    "tries again only when nothing but a machine was missing",
    () => {
      const job = (conclusion: string | null, runner_name: string | null) => ({
        status: conclusion ? "completed" : "in_progress",
        conclusion,
        runner_name,
      })
      const passed = job("success", "machine")
      const skipped = job("skipped", null)
      const noMachine = job("cancelled", "")
      const cases = [
        [[passed, skipped, noMachine], true],
        [[passed, noMachine, job("cancelled", null)], true],
        [[passed, job("failure", "machine")], false],
        [[noMachine, job("failure", "machine")], false],
        [[noMachine, job("cancelled", "machine")], false],
        [[passed, skipped], false],
      ] as const
      const filterOf = (file: string, name: string) =>
        workflow(file).jobs[name]!.steps![0]!.run!.match(/--jq '([^']+)'/)![1]!
      const ask = (filter: string, jobs: readonly object[]) =>
        JSON.parse(
          Bun.spawnSync(["jq", filter], {
            stdin: Buffer.from(JSON.stringify({ jobs })),
          }).stdout.toString(),
        )
      const release = filterOf("release.yml", "desktop-machine")
      for (const filter of [release, filterOf("retry.yml", "retry")])
        for (const [jobs, expected] of cases)
          expect(ask(filter, jobs)).toBe(expected)
      // The release is still running when it asks.
      expect(ask(release, [noMachine, job(null, "machine")])).toBe(true)
    },
  )

  it("skips the packages when a build had no machine", () => {
    expect(String(desktop.jobs.packages!.needs)).toBe("build")
    expect(desktop.jobs.packages!.if).toBeUndefined()
  })

  it("keeps the rest of a release independent of the desktop app", () => {
    for (const name of ["checksums", "publish-update-manifest"])
      expect(release.jobs[name]!.needs!.join()).not.toContain("desktop")
  })

  it("uploads nothing to a published release", () => {
    const upload = release.jobs["desktop-assets"]!.steps!.at(-1)!.run!
    expect(upload.indexOf(".isDraft")).toBeGreaterThan(-1)
    expect(upload.indexOf(".isDraft")).toBeLessThan(
      upload.indexOf("gh release upload"),
    )
  })
})

describe("desktop release", () => {
  let dir: string
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "noodle-desktop-release-"))
    for (const { platform } of desktopTargets) {
      const { installer, update } = desktopFiles(platform)
      writeFileSync(join(dir, installer), "app")
      writeFileSync(join(dir, update), "app")
      writeFileSync(join(dir, `${update}.sig`), `signature ${platform}\n`)
      for (const [type, name] of desktopPackages(platform)) {
        writeFileSync(join(dir, name), "app")
        writeFileSync(join(dir, `${name}.sig`), `signature ${type}\n`)
      }
    }
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it("covers the platforms of the CLI with names that its release does not use", () => {
    expect(desktopTargets.map(({ target }) => target)).toEqual(
      releaseTargets.map(({ target }) => target),
    )
    for (const { platform } of desktopTargets)
      for (const name of Object.values(desktopFiles(platform)))
        // The release of the CLI takes every noodle-* file.
        expect(name).not.toMatch(/^noodle-/)
  })

  it("lists the signed update of every platform", () => {
    const { version, platforms } = desktopManifest("v1.2.3", dir)
    expect(version).toBe("1.2.3")
    expect(Object.keys(platforms)).toEqual([
      "darwin-aarch64",
      "darwin-x86_64",
      "linux-aarch64",
      "linux-aarch64-deb",
      "linux-aarch64-rpm",
      "linux-x86_64",
      "linux-x86_64-deb",
      "linux-x86_64-rpm",
      "windows-x86_64",
    ])
    // An installed package looks for its own type first.
    expect(platforms["linux-x86_64-deb"]).toEqual({
      signature: "signature deb",
      url: "https://github.com/noodle-rest/noodle/releases/download/v1.2.3/Noodle-Desktop-beta-linux-x86_64.deb",
    })
    expect(platforms["darwin-aarch64"]).toEqual({
      signature: "signature macos-arm64",
      url: "https://github.com/noodle-rest/noodle/releases/download/v1.2.3/Noodle-Desktop-beta-macos-arm64.app.tar.gz",
    })
  })

  it("refuses a missing or empty file", () => {
    const { update } = desktopFiles("linux-arm64")
    writeFileSync(join(dir, `${update}.sig`), "")
    expect(() => desktopManifest("v1.2.3", dir)).toThrow("Empty")
    rmSync(join(dir, `${update}.sig`))
    expect(() => desktopManifest("v1.2.3", dir)).toThrow("ENOENT")
    expect(() => desktopManifest("1.2.3", dir)).toThrow("Invalid release tag")
  })

  it("never publishes an older version over a newer one", () => {
    const file = (version: string) => {
      const path = join(dir, `${version}.json`)
      writeFileSync(path, JSON.stringify({ version }))
      return path
    }
    const live = join(dir, "desktop.json")
    publishDesktopManifest(file("1.2.3"), live)
    publishDesktopManifest(file("1.10.0"), live)
    expect(() => publishDesktopManifest(file("1.9.9"), live)).toThrow(
      "Refusing to replace v1.10.0 with v1.9.9",
    )
    expect(JSON.parse(readFileSync(live, "utf8")).version).toBe("1.10.0")
  })
})
