import { expect, it } from "bun:test"
import { cliNotice } from "./cliNotice"

const cli = {
  path: "/home/ada/.local/bin/noodle",
  version: "1.2.3",
  homebrew: false,
  installed: true,
  onPath: true,
}
const say = (change: Partial<typeof cli>) =>
  cliNotice({ ...cli, ...change }, (path) => path.replace("/home/ada", "~"))

it("says where noodle is and what is left to do", () => {
  expect(say({})).toBe(
    "Installed noodle 1.2.3 in ~/.local/bin. Open a new terminal to use it.",
  )
  expect(say({ onPath: false })).toBe(
    'Installed noodle 1.2.3 in ~/.local/bin. To use it in a terminal, add that folder to your PATH: export PATH="$HOME/.local/bin:$PATH"',
  )
  expect(say({ installed: false })).toBe(
    "noodle 1.2.3 is already installed in ~/.local/bin.",
  )
  expect(say({ installed: false, homebrew: true, version: undefined })).toBe(
    "noodle is already installed with Homebrew.",
  )
})
