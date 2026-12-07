import { describe, expect, it } from "bun:test"
import { createServer } from "node:http"
import type { AddressInfo } from "node:net"
import { pipeResponse } from "../../dev/server"

describe("dev server response piping", () => {
  it("closes the connection when a stream fails after its headers", async () => {
    const piped = Promise.withResolvers<void>()
    const server = createServer((_request, response) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode("first"))
        },
        pull(controller) {
          controller.error(new Error("stream failed"))
        },
      })
      pipeResponse(response, new Response(body), "GET").then(
        piped.resolve,
        piped.reject,
      )
    })
    await new Promise<void>((resolve) =>
      server.listen(0, "127.0.0.1", () => resolve()),
    )
    try {
      const { port } = server.address() as AddressInfo
      const response = await fetch(`http://127.0.0.1:${port}/`)
      expect(response.status).toBe(200)
      await expect(response.text()).rejects.toThrow()
      await piped.promise
    } finally {
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  })
})
