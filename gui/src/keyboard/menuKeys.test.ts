import { expect, test } from "bun:test"
import { menuTarget } from "./menuKeys"

test("moves with arrows, Home, End, and first letters", () => {
  const labels = ["GET", "POST", "PUT", "DELETE"]
  expect(menuTarget(labels, -1, "ArrowDown")).toBe(0)
  expect(menuTarget(labels, 3, "ArrowDown")).toBe(0)
  expect(menuTarget(labels, -1, "ArrowUp")).toBe(3)
  expect(menuTarget(labels, 2, "Home")).toBe(0)
  expect(menuTarget(labels, 0, "End")).toBe(3)
  expect(menuTarget(labels, 0, "p")).toBe(1)
  expect(menuTarget(labels, 1, "p")).toBe(2)
  expect(menuTarget(labels, 2, "p")).toBe(1)
  expect(menuTarget(labels, 1, "x")).toBe(-1)
  expect(menuTarget(labels, 1, " ")).toBe(-1)
  expect(menuTarget(labels, 1, "Tab")).toBe(-1)
})
