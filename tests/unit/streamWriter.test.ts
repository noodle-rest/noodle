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

  it("writes an incomplete trailing UTF-8 sequence to a terminal", async () => {
    Object.defineProperty(stdout, "isTTY", { value: true, configurable: true })
    const written: string[] = []
    stdout.write = ((chunk: string, done?: (error?: Error) => void) => {
      written.push(chunk)
      done?.()
      return true
    }) as typeof stdout.write
    const writer = createStreamWriter(() => {}, new AbortController().signal)
    // "a" followed by the first two of the three bytes of "€".
    writer.write(progress(new Uint8Array([0x61, 0xe2, 0x82])))
    await writer.finish()
    expect(written.join("")).toBe("a�")
  })

  it("waits for drain after each event that fills stdout", async () => {
    const written: string[] = []
    stdout.write = ((chunk: string) => {
      written.push(chunk)
      return false
    }) as typeof stdout.write
    const controller = new AbortController()
    const writer = createStreamWriter(() => {}, controller.signal)
    const event = (data: string) => ({ event: "message", id: "", data })
    const waiting = writer.write({
      ...progress(new Uint8Array()),
      events: [event("a"), event("b")],
    })
    await Promise.resolve()
    expect(written).toHaveLength(1)
    controller.abort()
    await waiting
    expect(written).toHaveLength(1)
  })

  it("escapes C1 controls in event lines written to a terminal", async () => {
    Object.defineProperty(stdout, "isTTY", { value: true, configurable: true })
    const written: string[] = []
    stdout.write = ((chunk: string) => {
      written.push(chunk)
      return true
    }) as typeof stdout.write
    const writer = createStreamWriter(() => {}, new AbortController().signal)
    await writer.write({
      ...progress(new Uint8Array()),
      events: [{ event: "message", id: "", data: "a\u009bb" }],
    })
    expect(written.join("")).not.toContain("\u009b")
    expect(written.join("")).toContain("a\\u009bb")
  })

  it("keeps a non-EPIPE stdout error and fails the next write", () => {
    stdout.write = (() => true) as typeof stdout.write
    const writer = createStreamWriter(() => {}, new AbortController().signal)
    writer.listen()
    try {
      stdout.emit(
        "error",
        Object.assign(new Error("disk full"), { code: "ENOSPC" }),
      )
      expect(writer.failure).toBeInstanceOf(Error)
      expect(() => writer.write(progress(new Uint8Array([120])))).toThrow(
        "disk full",
      )
    } finally {
      writer.unlisten()
    }
  })

  it("observes a final write that fails after the body ended", async () => {
    const pending: Array<(error?: Error) => void> = []
    stdout.write = ((_chunk: string, done?: (error?: Error) => void) => {
      if (done) pending.push(done)
      return true
    }) as typeof stdout.write
    const writer = createStreamWriter(() => {}, new AbortController().signal)
    writer.listen()
    try {
      await writer.write(progress(new TextEncoder().encode("last")))
      const finishing = writer.finish()
      expect(writer.failure).toBeUndefined()
      // stdout reports the failed flush after the body already ended.
      pending.shift()?.(
        Object.assign(new Error("disk full"), { code: "ENOSPC" }),
      )
      await finishing
      expect((writer.failure as Error).message).toBe("disk full")
    } finally {
      writer.unlisten()
    }
  })

  it("reports a reader that closes after the body ended as a broken pipe", async () => {
    let brokenPipes = 0
    stdout.write = ((_chunk: string, done?: (error?: Error) => void) => {
      done?.(Object.assign(new Error("write EPIPE"), { code: "EPIPE" }))
      return true
    }) as typeof stdout.write
    const writer = createStreamWriter(
      () => brokenPipes++,
      new AbortController().signal,
    )
    await writer.finish()
    expect(writer.broken).toBe(true)
    expect(writer.failure).toBeUndefined()
    expect(brokenPipes).toBe(1)
  })
})
