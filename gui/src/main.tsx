import { LucideProvider } from "lucide-react"
import { createRoot } from "react-dom/client"
import "@fontsource-variable/geist"
import "@fontsource-variable/geist-mono"
import { App } from "./app/App"
import { keepSelectionInText } from "./app/textSelection"
import { showTooltips } from "./app/tooltips"
import { WindowButtons } from "./app/WindowButtons"
import { call } from "./backend/noodle"
import "./styles/index.css"
import { applyTheme } from "./theme"

keepSelectionInText()
showTooltips()
const root = createRoot(document.getElementById("root")!)
try {
  const settings = await call("settings", undefined)
  applyTheme(settings.theme, settings.theme_mode)
  root.render(
    <LucideProvider size={16}>
      <WindowButtons />
      <App initial={settings} />
    </LucideProvider>,
  )
} catch (error) {
  applyTheme(null)
  root.render(
    <>
      <WindowButtons />
      <p className="error" role="alert">
        {error instanceof Error ? error.message : String(error)}
      </p>
    </>,
  )
}
