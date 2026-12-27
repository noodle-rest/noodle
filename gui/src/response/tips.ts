import type { ActionName } from "../keyboard/keys"

/**
 * What this app can do, from the tips of the terminal app. The name of an
 * action in braces shows as its key. Short, so that a tip fits on one line.
 */
export const TIPS = [
  "Send from anywhere, also while you type, with {request_send}",
  "Find any request with {request_find}",
  "Every command is in the palette: {command_palette}",
  "See all shortcuts with {help_toggle}",
  "Jump to a pane or tab: press {jump_mode}, then its letter",
  "Switch the environment with {env_picker}",
  "Go to the next environment with {env_cycle}",
  "Edit your environments with {env_editor}",
  "Give the active pane all the space with {pane_expand}",
  "Put the panes side by side, or stacked, with {layout_toggle}",
  "Show or hide the sidebar with {sidebar_toggle}",
  "Drag the line between two panes to resize them",
  "Double-click the line between two panes to reset their size",
  "Switch a JSON or XML body to Visual and back with {response_body_view}",
  "Filter a JSON body with JSONPath: press {response_query}",
  "Copy what the open response tab shows with {response_copy_body}",
  "Format a JSON body or a script with {editor_format}",
  "Duplicate the open request with {request_clone}",
  "Change the theme with {theme_picker}",
  "Type $ in the URL, a header, or a body to use a variable",
  "Type $random. or $time. in a body to generate a value",
  "Write :name in the URL to add a path parameter",
  "Add checks, captures, and scripts with the + of the request tabs",
  "The Headers tab also lists the headers that were sent",
  "The Network tab shows where the time of a request goes",
  "The Timeline tab keeps the responses of earlier sends",
]

/** The parts of each tip: every second one is a key. Without its key, a tip is no help. */
export const tipsFor = (keyFor: (name: ActionName) => string | undefined) =>
  TIPS.map((tip) =>
    tip
      .split(/\{(\w+)\}/)
      .map((part, index) => (index % 2 ? keyFor(part as ActionName) : part)),
  ).filter((parts) => parts.every((part) => part !== undefined))
