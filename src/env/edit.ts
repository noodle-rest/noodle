import { dirname } from "node:path"
import type { Environment, SecretStatus } from "../schema"
import {
  deleteStoredSecret,
  getStoredSecret,
  setStoredSecret,
} from "../secrets"
import { isValidVariableName } from "../variableReference"
import { env } from "."

/**
 * Editing an environment with its stored secrets, for every app: the file and
 * the vault change together, or not at all.
 */
let nextVarId = 1
export const newVarId = () => nextVarId++

export interface VarRow {
  id: number
  key: string
  value: string
  enabled: boolean
  secret?: boolean
  originSecret?: boolean
  secretStatus?: SecretStatus
  valueChanged?: boolean
}

export interface EnvDraft {
  name: string
  color: string | undefined
  varRows: VarRow[]
}

async function attemptRollback(
  failures: unknown[],
  operation: () => Promise<unknown>,
): Promise<void> {
  try {
    await operation()
  } catch (error) {
    failures.push(error)
  }
}

function withRollbackFailures(original: unknown, failures: unknown[]): Error {
  if (failures.length === 0) {
    return original instanceof Error ? original : new Error(String(original))
  }
  return new Error(
    `${errorMessage(original)}; rollback failed: ${failures.map(errorMessage).join("; ")}`,
    { cause: original },
  )
}

/** An environment as it was read, to find what a draft changed. */
export interface OriginalEnv {
  name: string
  color: string | undefined
  vars: Record<string, string>
  disabledVars: Record<string, string>
  secretVars: Record<string, SecretStatus>
  varRows: VarRow[]
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function setOwn<T>(record: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(record, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  })
}

function envToVarRows(environment: Environment): VarRow[] {
  const vars = environment.vars
  const disabledVars = environment.disabledVars ?? {}
  const secretVars = environment.secretVars ?? {}
  const rows: VarRow[] = []
  for (const [key, value] of Object.entries(vars)) {
    if (Object.hasOwn(secretVars, key)) continue
    rows.push({ id: newVarId(), key, value, enabled: true, secret: false })
  }
  for (const [key, value] of Object.entries(disabledVars)) {
    if (Object.hasOwn(secretVars, key)) continue
    rows.push({ id: newVarId(), key, value, enabled: false, secret: false })
  }
  for (const [key, status] of Object.entries(secretVars)) {
    rows.push({
      id: newVarId(),
      key,
      value: Object.hasOwn(vars, key) ? vars[key]! : "",
      enabled: status !== "disabled",
      secret: true,
      originSecret: true,
      secretStatus: status,
    })
  }
  return rows
}

function varRowsToEnv(rows: VarRow[]): {
  vars: Record<string, string>
  disabledVars: Record<string, string>
  secretVars: Record<string, SecretStatus>
} {
  const vars: Record<string, string> = {}
  const disabledVars: Record<string, string> = {}
  const secretVars: Record<string, SecretStatus> = {}
  for (const row of rows) {
    if (row.key === "") continue
    if (row.secret) {
      setOwn(
        secretVars,
        row.key,
        row.enabled ? (row.secretStatus ?? "missing") : "disabled",
      )
      continue
    }
    if (row.enabled) {
      setOwn(vars, row.key, row.value)
    } else {
      setOwn(disabledVars, row.key, row.value)
    }
  }
  return { vars, disabledVars, secretVars }
}

export function dirtyChanged(
  original: OriginalEnv | null,
  name: string,
  color: string | undefined,
  rows: VarRow[],
): boolean {
  if (!original) return name !== "" || rows.length > 0
  if (name !== original.name) return true
  if (color !== original.color) return true

  const { vars, disabledVars, secretVars } = varRowsToEnv(rows)
  const allKeys = new Set([
    ...Object.keys(original.vars),
    ...Object.keys(original.disabledVars),
    ...Object.keys(vars),
    ...Object.keys(disabledVars),
    ...Object.keys(original.secretVars),
    ...Object.keys(secretVars),
  ])
  for (const key of allKeys) {
    const origEnabled = Object.hasOwn(original.vars, key)
    const nowEnabled = Object.hasOwn(vars, key)
    const wasSecret = Object.hasOwn(original.secretVars, key)
    const isSecret = Object.hasOwn(secretVars, key)
    if (wasSecret !== isSecret) return true
    if (Object.hasOwn(secretVars, key)) {
      const originallyDisabled = original.secretVars[key] === "disabled"
      const nowDisabled = secretVars[key] === "disabled"
      if (originallyDisabled !== nowDisabled) return true
      const originalRow = original.varRows.find((row) => row.key === key)
      const nextRow = rows.find((row) => row.key === key)
      if (originalRow?.id !== nextRow?.id || nextRow?.valueChanged) return true
      continue
    }
    if (origEnabled !== nowEnabled) return true
    const origVal = origEnabled
      ? original.vars[key]
      : original.disabledVars[key]
    const nowVal = nowEnabled ? vars[key] : disabledVars[key]
    if (origVal !== nowVal) return true
  }
  return false
}

/** A draft of a loaded environment, and its original. */
export function environmentDraft(loaded: Environment): {
  draft: EnvDraft
  original: OriginalEnv
} {
  const rows = envToVarRows(loaded)
  const draft = {
    name: loaded.name,
    color: loaded.color,
    varRows: rows,
  }
  const original = {
    name: loaded.name,
    color: loaded.color,
    vars: { ...loaded.vars },
    disabledVars: { ...(loaded.disabledVars ?? {}) },
    secretVars: { ...(loaded.secretVars ?? {}) },
    varRows: rows.map((row) => ({ ...row })),
  }
  return { draft, original }
}

/** Without an original, the draft becomes a new environment. */
export async function saveEnvironmentDraft(
  environmentsDir: string,
  draft: EnvDraft,
  original: OriginalEnv | null,
): Promise<{ draft: EnvDraft; original: OriginalEnv }> {
  const oldName =
    original && original.name !== draft.name ? original.name : null
  return env.withEnvironmentLock(environmentsDir, async () => {
    if (original)
      await env.assertEnvironmentUnchanged(environmentsDir, original)
    const collectionDir = dirname(environmentsDir)
    for (const before of original?.varRows ?? []) {
      if (
        before.secret &&
        before.secretStatus === "keychain" &&
        (await getStoredSecret(collectionDir, original!.name, before.key)) !==
          before.value
      )
        throw new Error("Environment changed on disk; reopen it before saving")
    }
    const duplicate = draft.varRows.find(
      (row, index) =>
        row.key &&
        draft.varRows.findIndex((candidate) => candidate.key === row.key) !==
          index,
    )
    if (duplicate) throw new Error(`Duplicate variable "${duplicate.key}"`)
    const invalid = draft.varRows.find(
      (row) =>
        row.key !== "" &&
        (row.key === "_color" || !isValidVariableName(row.key)),
    )
    if (invalid) throw new Error(`Invalid variable name "${invalid.key}"`)

    const originalById = new Map(
      (original?.varRows ?? []).map((row) => [row.id, row]),
    )

    const written: {
      environment: string
      key: string
      previous: string | null
    }[] = []
    const deleted: {
      environment: string
      key: string
      previous: string
    }[] = []
    const cleanup: { environment: string; key: string }[] = []
    // The stored values that the original does not have, because they were not
    // read while off. Before the first write, which can take one of their names.
    const unread = new Map<number, string>()
    for (const { id, key, secret, valueChanged } of draft.varRows) {
      const before = originalById.get(id)
      const moves = before?.key !== key || original?.name !== draft.name
      if (!secret || !before?.secret || !moves || valueChanged) continue
      if (!/^(disabled|missing)$/.test(before.secretStatus ?? "")) continue
      const value = await getStoredSecret(
        collectionDir,
        original!.name,
        before.key,
      )
      if (value) unread.set(id, value)
    }
    try {
      for (const row of draft.varRows) {
        const before = originalById.get(row.id)
        if (row.secret) {
          const destinationChanged =
            !before?.secret ||
            before.key !== row.key ||
            original?.name !== draft.name
          if (
            destinationChanged &&
            before?.secretStatus === "process" &&
            !row.valueChanged
          ) {
            throw new Error(
              `Enter a replacement value before renaming process-sourced secret "${before.key}"`,
            )
          }
          let value: string | undefined
          if (row.valueChanged || !before?.secret) value = row.value
          else if (destinationChanged) {
            value =
              before.secretStatus === "keychain"
                ? before.value
                : unread.get(row.id)
          }
          if (value) {
            const previous = await getStoredSecret(
              collectionDir,
              draft.name,
              row.key,
            )
            await setStoredSecret(collectionDir, draft.name, row.key, value)
            written.push({
              environment: draft.name,
              key: row.key,
              previous,
            })
            row.secretStatus = row.enabled
              ? Object.hasOwn(process.env, row.key)
                ? "process"
                : "keychain"
              : "disabled"
          } else if (Object.hasOwn(process.env, row.key)) {
            row.secretStatus = row.enabled ? "process" : "disabled"
          } else if (!before?.secret || row.valueChanged) {
            throw new Error(`Secret "${row.key}" must not be empty`)
          }
          if (
            before?.secret &&
            (before.key !== row.key || original?.name !== draft.name)
          ) {
            cleanup.push({
              environment: original!.name,
              key: before.key,
            })
          }
        } else if (before?.secret) {
          const canReuseStoredValue =
            before.secretStatus === "keychain" && row.value !== ""
          if (!row.valueChanged && !canReuseStoredValue) {
            throw new Error(
              `Enter a plaintext value before unmarking "${row.key}"`,
            )
          }
          cleanup.push({ environment: original!.name, key: before.key })
        }
      }

      for (const before of original?.varRows ?? []) {
        if (
          before.secret &&
          !draft.varRows.some(
            (row) =>
              row.id === before.id ||
              // Its value stays below the one of the process.
              (row.secret &&
                row.key === before.key &&
                draft.name === original?.name),
          )
        ) {
          cleanup.push({ environment: original!.name, key: before.key })
        }
      }

      const { vars, disabledVars, secretVars } = varRowsToEnv(draft.varRows)

      for (const target of cleanup) {
        // Another secret may have taken the name.
        const reused = written.some(
          ({ environment, key }) =>
            environment === target.environment && key === target.key,
        )
        if (reused) continue
        const previous = await getStoredSecret(
          collectionDir,
          target.environment,
          target.key,
        )
        const removed = await deleteStoredSecret(
          collectionDir,
          target.environment,
          target.key,
        )
        if (removed && previous !== null) {
          deleted.push({ ...target, previous })
        }
      }

      await env.saveEnvironment(
        environmentsDir,
        {
          name: draft.name,
          vars,
          color: draft.color,
          disabledVars,
          secretVars,
        },
        { mode: oldName || !original ? "create" : "replace" },
      )

      if (oldName) {
        try {
          await env.deleteEnvironment(environmentsDir, oldName)
        } catch {
          // old file may already be gone
        }
      }

      const savedRows = draft.varRows.map((row) => ({
        ...row,
        value:
          row.secret && row.secretStatus === "process"
            ? process.env[row.key]!
            : (row.enabled && unread.get(row.id)) || row.value,
        originSecret: row.secret,
        secretStatus: row.secret ? row.secretStatus : undefined,
        valueChanged: false,
      }))
      const nextOriginal = {
        name: draft.name,
        color: draft.color,
        vars,
        disabledVars,
        secretVars,
        varRows: savedRows.map((row) => ({ ...row })),
      }
      const nextDraft = { ...draft, varRows: savedRows }
      return { draft: nextDraft, original: nextOriginal }
    } catch (error) {
      const rollbackFailures: unknown[] = []
      for (const item of deleted.reverse()) {
        await attemptRollback(rollbackFailures, () =>
          setStoredSecret(
            collectionDir,
            item.environment,
            item.key,
            item.previous,
          ),
        )
      }
      for (const item of written.reverse()) {
        const previous = item.previous
        if (previous !== null) {
          await attemptRollback(rollbackFailures, () =>
            setStoredSecret(
              collectionDir,
              item.environment,
              item.key,
              previous,
            ),
          )
        } else {
          await attemptRollback(rollbackFailures, () =>
            deleteStoredSecret(collectionDir, item.environment, item.key),
          )
        }
      }
      throw withRollbackFailures(error, rollbackFailures)
    }
  })
}

export async function deleteEnvironmentWithSecrets(
  environmentsDir: string,
  name: string,
): Promise<void> {
  const collectionDir = dirname(environmentsDir)
  const deleted: { key: string; previous: string }[] = []
  await env.withEnvironmentLock(environmentsDir, async () => {
    try {
      const current = await env.loadEnvironment(environmentsDir, name, {
        resolveSecrets: false,
      })
      for (const key of Object.keys(current.secretVars ?? {})) {
        const previous = await getStoredSecret(collectionDir, name, key)
        const removed = await deleteStoredSecret(collectionDir, name, key)
        if (removed && previous !== null) deleted.push({ key, previous })
      }
      await env.deleteEnvironment(environmentsDir, name)
    } catch (error: unknown) {
      const rollbackFailures: unknown[] = []
      for (const item of deleted.reverse()) {
        await attemptRollback(rollbackFailures, () =>
          setStoredSecret(collectionDir, name, item.key, item.previous),
        )
      }
      throw withRollbackFailures(error, rollbackFailures)
    }
  })
}

export async function cloneEnvironmentWithSecrets(
  environmentsDir: string,
  source: string,
  target: string,
  copySecrets: boolean,
): Promise<void> {
  const collectionDir = dirname(environmentsDir)
  const copied: string[] = []
  let cloned = false
  await env.withEnvironmentLock(environmentsDir, async () => {
    try {
      const { secretVars } = await env.loadEnvironment(
        environmentsDir,
        source,
        { resolveSecrets: false },
      )
      await env.cloneEnvironment(environmentsDir, source, target)
      cloned = true
      if (!copySecrets) return
      for (const key of Object.keys(secretVars ?? {})) {
        const value = await getStoredSecret(collectionDir, source, key)
        if (!value) continue
        await setStoredSecret(collectionDir, target, key, value)
        copied.push(key)
      }
    } catch (error: unknown) {
      const rollbackFailures: unknown[] = []
      for (const key of copied.reverse()) {
        await attemptRollback(rollbackFailures, () =>
          deleteStoredSecret(collectionDir, target, key),
        )
      }
      if (cloned) {
        await attemptRollback(rollbackFailures, () =>
          env.deleteEnvironment(environmentsDir, target),
        )
      }
      throw withRollbackFailures(error, rollbackFailures)
    }
  })
}
