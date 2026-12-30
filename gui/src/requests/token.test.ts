import { expect, it } from "bun:test"
import { expiry } from "./TokenActions"

it("says how long a token still works", () => {
  const after = (minutes: number) => expiry(minutes * 60_000, 0)
  expect(after(0)).toBe("Expired")
  expect(after(-5)).toBe("Expired")
  expect(after(0.5)).toBe("Expires in less than 1 min")
  expect(after(42.9)).toBe("Expires in 42 min")
  expect(after(125)).toBe("Expires in 2 h")
  expect(after(60 * 24 * 30)).toBe("Expires in 30 days")
  expect(expiry(undefined, 0)).toBe("Token ready")
})
