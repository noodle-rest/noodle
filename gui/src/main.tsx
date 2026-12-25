import { createRoot } from "react-dom/client"
import { App } from "./App"
import { loadThemeName } from "./noodle"
import "./styles.css"
import { applyTheme } from "./theme"

applyTheme(await loadThemeName().catch(() => null))
createRoot(document.getElementById("root")!).render(<App />)
