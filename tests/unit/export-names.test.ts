import { expect, it } from "bun:test"
import { activityFileName, entryFileName } from "../../src/format"

it("names exported files", () => {
  expect(activityFileName("api/users", "local")).toBe(
    "users-local-activity.csv",
  )
  expect(activityFileName("users", null)).toBe("users-activity.csv")
  expect(entryFileName("users/get", 1000)).toMatch(
    /^get-\d{4}-\d\d-\d\d-\d{6}\.yml$/,
  )
  // A name is never cut in the middle of a character.
  const long = entryFileName("ñ".repeat(150), 1000)
  expect(long).toStartWith(`${"ñ".repeat(100)}-`)
  expect(entryFileName(`a${"ñ".repeat(150)}`, 1000)).not.toContain("\uFFFD")
})
