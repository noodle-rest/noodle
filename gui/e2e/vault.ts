import { readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { transport } from "../../src/requests/httpTransport"
import { setSecretBackendForTests } from "../../src/secrets"

// Loaded into the noodle of the tests before it starts, so that no test reads or
// changes the keychain of the user. A file, because each page starts a new noodle.
const file = join(process.env.HOME!, "vault.json")
const read = (): Record<string, string> => {
  try {
    return JSON.parse(readFileSync(file, "utf8"))
  } catch {
    return {}
  }
}
const write = (change: (vault: Record<string, string>) => unknown) => {
  const vault = read()
  change(vault)
  writeFileSync(file, JSON.stringify(vault))
}
const keyOf = ({ service, name }: { service: string; name: string }) =>
  `${service} ${name}`

// A link would open in the browser of the user, and a folder in an editor; what
// opens goes to a file instead. The same two editors are on every computer.
const { spawn, which } = Bun
const EDITORS = ["zed", "code"]
Bun.which = (command, options) =>
  EDITORS.includes(command) ? command : which(command, options)
Bun.spawn = ((command: string[], ...rest: []) => {
  if (!/^(open|xdg-open|explorer\.exe|zed|code)$/.test(command[0]!))
    return spawn(command, ...rest)
  writeFileSync(join(process.env.HOME!, "opened.txt"), command.join(" "))
  return { exited: Promise.resolve(0) }
}) as typeof Bun.spawn

// Every version has its post, without asking the real website.
const { fetch } = transport
transport.fetch = async (url, init) =>
  String(url).startsWith("https://noodlerest.dev/")
    ? new Response()
    : fetch(url, init)

setSecretBackendForTests({
  get: async (secret) => read()[keyOf(secret)] ?? null,
  set: async (secret) =>
    write((vault) => (vault[keyOf(secret)] = secret.value)),
  delete: async (secret) => {
    const had = keyOf(secret) in read()
    write((vault) => delete vault[keyOf(secret)])
    return had
  },
})
