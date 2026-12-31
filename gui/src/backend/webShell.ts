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
  progress?: Channel<number>
  button?: string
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
  // A browser has a frame of its own. This shows the buttons of Windows and Linux.
  else if (command === "is_maximized") {
    const pressed = localStorage.getItem("noodle-window")
    return pressed && pressed === "maximize"
  } else if (command === "press_window_button") {
    const restore = args.button === localStorage.getItem("noodle-window")
    localStorage.setItem("noodle-window", restore ? "restore" : args.button!)
    dispatchEvent(new Event("resize"))
  }
  // Only an installed app updates itself. This shows how that looks.
  else if (command === "check_update")
    return localStorage.getItem("noodle-update")
  else if (command === "download_update") args.progress!.onmessage(50)
  else if (command === "install_update") {
    // Linux asks for a password, which can be cancelled.
    const problem = localStorage.getItem("noodle-update-problem")
    if (problem) throw problem
    localStorage.removeItem("noodle-update")
    unsaved = false
    location.reload()
  }
}
