// Takes the place of @tauri-apps/api/core in the browser; see vite.web.config.ts.

const hot = import.meta.hot!

export class Channel<T> {
  onmessage: (message: T) => void = () => {}
}

export const isTauri = () => false

interface Args {
  messages?: Channel<string>
  message?: string
  unsaved?: boolean
  name?: string
  directory?: boolean
}

let messages = new Channel<string>()
let unsaved = false
hot.on("noodle:message", (line: string) => messages.onmessage(line))
addEventListener("beforeunload", (event) => {
  if (unsaved) event.preventDefault()
})

export async function invoke(command: string, args: Args = {}) {
  if (command === "connect") {
    messages = args.messages!
    hot.send("noodle:connect")
  } else if (command === "send") hot.send("noodle:send", args.message)
  else if (command === "set_unsaved") unsaved = args.unsaved!
  // A page cannot learn the path of a file that is chosen in a browser.
  else if (command === "pick_file")
    return prompt(args.directory ? "Path of the folder" : "Path of the file")
  else if (command === "save_file")
    return prompt("Save as", `@/Downloads/${args.name}`)
}
