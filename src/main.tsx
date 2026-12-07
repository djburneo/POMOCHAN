import React from "react";
import ReactDOM from "react-dom/client";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import "@fontsource-variable/inter-tight";
import App from "./App";
import Overlay from "./Overlay";
import "./styles.css";

const label = getCurrentWebviewWindow().label;
document.documentElement.classList.add(label);

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>{label === "overlay" ? <Overlay /> : <App />}</React.StrictMode>,
);
