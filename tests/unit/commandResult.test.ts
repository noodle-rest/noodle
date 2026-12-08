import { afterEach, expect, it, spyOn } from "bun:test"
import { emitCommand } from "../../src/app/commandResult"

afterEach(() => {
  process.exitCode = 0
})

it("names a failure that a silent human formatter does not print", async () => {
  const stderr = spyOn(process.stderr, "write").mockImplementation(() => true)
  const stdout = spyOn(process.stdout, "write").mockImplementation(() => true)
  try {
    await emitCommand(
      false,
      async () => ({ data: null, failed: true }),
      () => undefined,
    )
    await emitCommand(
      false,
      async () => ({ data: null, failed: true, errors: ["bad input"] }),
      () => undefined,
    )
    expect(stdout).not.toHaveBeenCalled()
    expect(stderr.mock.calls.map(([text]) => text)).toEqual([
      "error: command failed\n",
      "error: bad input\n",
    ])
    expect(process.exitCode).toBe(1)
  } finally {
    stderr.mockRestore()
    stdout.mockRestore()
  }
})
