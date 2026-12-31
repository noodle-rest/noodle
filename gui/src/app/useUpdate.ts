import { useEffect, useState } from "react"
import { checkUpdate, downloadUpdate, installUpdate } from "../backend/noodle"
import type { Notice } from "./useWorkspace"

type Phase =
  | { name: "idle" | "checking" | "installing" }
  | { name: "available" | "ready"; version: string }
  | { name: "downloading"; version: string; percent: number }

/** A newer version of the app: found at the start, and then one click for each step. */
export function useUpdate({
  say,
  restart,
}: {
  say: (notice: Notice) => void
  /** Installs it now, or first asks about unsaved changes. */
  restart: () => void
}) {
  const [phase, setPhase] = useState<Phase>({ name: "idle" })

  const check = async (quiet?: boolean) => {
    setPhase({ name: "checking" })
    try {
      const version = await checkUpdate()
      if (version) {
        setPhase({ name: "available", version })
        return
      }
      setPhase({ name: "idle" })
      if (!quiet) say({ text: "This is the latest version" })
    } catch (error) {
      setPhase({ name: "idle" })
      // Without a network, for example. Nobody asked for it.
      if (!quiet) say({ text: String(error), error: true })
    }
  }
  useEffect(() => void check(true), [])

  const download = async (version: string) => {
    setPhase({ name: "downloading", version, percent: 0 })
    try {
      await downloadUpdate((percent) =>
        setPhase({ name: "downloading", version, percent }),
      )
      setPhase({ name: "ready", version })
    } catch (error) {
      setPhase({ name: "available", version })
      say({ text: `Could not download it: ${error}`, error: true })
    }
  }

  /** Only `restart` calls it, because it ends the app. */
  const install = async () => {
    if (phase.name !== "ready") return
    setPhase({ name: "installing" })
    // What someone types now would be lost without a question. An open dialog,
    // such as the settings, is not inert with the page.
    const page = [document.body, ...document.querySelectorAll("dialog")]
    for (const part of page) part.inert = true
    try {
      await installUpdate()
    } catch (error) {
      for (const part of page) part.inert = false
      setPhase({ name: "available", version: phase.version })
      say({ text: `Could not install it: ${error}`, error: true })
    }
  }

  /** What the button of About and the command do next. */
  const next = (): { label: string; run?: () => void } => {
    switch (phase.name) {
      case "idle":
        return { label: "Check for updates", run: () => void check() }
      case "checking":
        return { label: "Checking for updates…" }
      case "available":
        return {
          label: `Update to ${phase.version}`,
          run: () => void download(phase.version),
        }
      case "downloading":
        return { label: `Downloading ${phase.version}… ${phase.percent}%` }
      case "ready":
        return { label: `Restart to update to ${phase.version}`, run: restart }
      case "installing":
        return { label: "Installing…" }
    }
  }
  const isNew = phase.name === "available" || phase.name === "ready"
  return { ...next(), isNew, install }
}
