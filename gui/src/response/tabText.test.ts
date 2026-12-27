import { expect, it } from "bun:test"
import type { SendResult } from "../backend/noodle"
import { tabText } from "./tabText"

/** Only the fields that the texts read. */
const response = (fields: object) =>
  ({ status: 200, headers: {}, ...fields }) as SendResult["response"]
const result = (fields: object) => fields as Partial<SendResult>

it("has nothing to copy in an empty tab, or in the body", () => {
  const empty = response({ body: "{}" })
  for (const tab of [
    "Body",
    "Headers",
    "Network",
    "Timeline",
    "Cookies",
    "Results",
  ] as const) {
    expect(tabText(tab, empty, result({}))).toBeUndefined()
    expect(tabText(tab, undefined, undefined)).toBeUndefined()
  }
})

it("writes headers and cookies as they are shown", () => {
  const shown = response({
    headers: { "content-type": "text/plain", etag: "1" },
    sentHeaders: { Accept: "*/*" },
    cookies: [{ name: "id", value: "a=b", path: "/", httpOnly: true }],
    sentCookies: [{ name: "id", value: "old" }],
  })
  expect(tabText("Headers", shown, {})!.text()).toBe(
    "Received\ncontent-type: text/plain\netag: 1\n\nSent\nAccept: */*",
  )
  expect(tabText("Cookies", shown, {})!.text()).toBe(
    "Received\nid=a=b; Path=/; HttpOnly\n\nSent\nid=old",
  )
  const onlySent = response({ headers: {}, sentHeaders: { Accept: "*/*" } })
  expect(tabText("Headers", onlySent, {})!.text()).toBe("Sent\nAccept: */*")
})

it("writes the network events, also before the response is complete", () => {
  const network = [
    { type: "request", timeMs: 0.4, message: "GET /" },
    { type: "complete", timeMs: 9, message: "not shown" },
  ]
  expect(tabText("Network", undefined, result({ network }))!.text()).toBe(
    "Events\n0 ms: GET /",
  )
  const complete = response({
    timeMs: 9,
    timings: { ttfbMs: 5, downloadMs: 4 },
  })
  const text = tabText(
    "Network",
    complete,
    result({ network, response: complete }),
  )!.text()
  expect(text).toStartWith("Timing\n")
  expect(text).toContain("\n\nSummary\nFirst byte: 5 ms\n\nEvents\n")
})

it("copies no results when nothing ran", () => {
  const assertions = { evaluated: false, results: [] }
  const scripts = {
    evaluated: true,
    results: [
      { phase: "pre", scope: "request", cancelled: true, durationMs: 1 },
    ],
  }
  const text = (execution: object) =>
    tabText("Results", undefined, result({ execution }))
  expect(text({ assertions })).toBeUndefined()
  expect(text({ assertions, scripts })).toBeDefined()
})

it("writes the results with their marks and logs", () => {
  const logs = [{ level: "log", message: "one\ntwo" }]
  const execution = {
    assertions: {
      evaluated: true,
      results: [
        {
          expression: "status",
          operator: "equals",
          expected: 200,
          actual: 200,
          passed: true,
        },
        {
          expression: "status",
          operator: "equals",
          expected: 201,
          actual: 200,
          passed: false,
        },
      ],
    },
    tests: {
      evaluated: true,
      results: [{ name: "works", passed: true, durationMs: 1.2 }],
      logs,
    },
    captures: { evaluated: false, results: [] },
  }
  expect(tabText("Results", undefined, result({ execution }))!.text()).toBe(
    [
      "Assertions",
      "✗ status equals 201: got 200",
      "✓ status equals 200: 200",
      "",
      "Tests",
      "✓ works (1 ms)",
      "    one",
      "    two",
      "",
      "Captures",
      "– Not run",
    ].join("\n"),
  )
})
