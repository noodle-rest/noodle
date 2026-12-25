import { createRoot } from "react-dom/client"
import { App } from "./App"
import { call } from "./noodle"
import "./styles.css"
import { applyTheme } from "./theme"

const root = createRoot(document.getElementById("root")!)
try {
  const { theme, layout, collections } = await call("settings", undefined)
  applyTheme(theme)
  root.render(<App collections={collections} layout={layout} />)
} catch (error) {
  applyTheme(null)
  root.render(
    <p className="error" role="alert">
      {error instanceof Error ? error.message : String(error)}
    </p>,
  )
}
