import BreakScreen from "./BreakScreen"
import React from "react"
import ReactDOM from "react-dom/client"
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow"
import "@fontsource-variable/inter-tight"
import App from "./App"
import Overlay from "./Overlay"
import DesktopNotice from "./Notice"
import { Language } from "./language"
import { usePreferences } from "./preferences"
import "./styles.css"
import "./Configuration.css"

const label = getCurrentWebviewWindow().label
document.documentElement.classList.add(label)

function Root() {
  const { prefs, save } = usePreferences()
  return (
    <Language.Provider value={prefs.language}>
      {label.startsWith("break-") ? <BreakScreen /> : label === "notice" ? <DesktopNotice /> : label === "overlay" ? <Overlay /> : <App prefs={prefs} save={save} />}
    </Language.Provider>
  )
}

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode><Root /></React.StrictMode>
)
