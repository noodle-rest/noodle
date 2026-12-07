import { afterEach, describe, expect, it } from "bun:test"
import { createStreamWriter } from "../../src/app/commands/automation"
import type { BodyProgress } from "../../src/requests/send"

const stdout = process.stdout
const originalWrite = stdout.write
const originalTTY = Object.getOwnPropertyDescriptor(stdout, "isTTY")

afterEach(() => {
  stdout.write = originalWrite
  if (originalTTY) Object.defineProperty(stdout, "isTTY", originalTTY)
  else delete (stdout as { isTTY?: boolean }).isTTY
})

const progress = (chunk: Uint8Array): BodyProgress => ({
  status: 200,
  statusText: "OK",
  headers: {},
  bytes: chunk.byteLength,
  chunks: 1,
  chunk,
  truncated: false,
  cookies: [],
})

describe("request run stream writer", () => {
  it("stops waiting for a stalled reader when the run is cancelled", async () => {
    stdout.write = (() => false) as typeof stdout.write
    const controller = new AbortController()
    const writer = createStreamWriter(() => {}, controller.signal)
    const waiting = writer.write(progress(new Uint8Array([120])))
    expect(waiting).toBeInstanceOf(Promise)
    controller.abort()
    await waiting
  })

  it("does not wait for drain after the run was cancelled", async () => {
    stdout.write = (() => false) as typeof stdout.write
    const controller = new AbortController()
    controller.abort()
    const writer = createStreamWriter(() => {}, controller.signal)
    await writer.write(progress(new Uint8Array([120])))
  })

  it("writes an incomplete trailing UTF-8 sequence to a terminal", () => {
    Object.defineProperty(stdout, "isTTY", { value: true, configurable: true })
    const written: string[] = []
    stdout.write = ((chunk: string) => {
      written.push(chunk)
      return true
    }) as typeof stdout.write
    const writer = createStreamWriter(() => {}, new AbortController().signal)
    // "a" followed by the first two of the three bytes of "€".
    writer.write(progress(new Uint8Array([0x61, 0xe2, 0x82])))
    writer.finish()
    expect(written.join("")).toBe("a�")
  })
})
