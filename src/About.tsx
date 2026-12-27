import { getVersion } from "@tauri-apps/api/app"
import { openUrl } from "@tauri-apps/plugin-opener"
import { useEffect, useState } from "react"
import { translate } from "./language"

const contact = "velika@example.com"

export default function About({ language }: { language: string }) {
  const t = translate(language)
  const [version, setVersion] = useState("")
  const [failed, setFailed] = useState(false)
  useEffect(() => { void getVersion().then(setVersion) }, [])
  return (
    <div className="about">
      <div className="social">
        <button disabled aria-label="Twitter">
          <svg viewBox="0 0 24 24"><path d="M22 5a9 9 0 0 1-2.4.7A4.2 4.2 0 0 0 21.4 3a8 8 0 0 1-2.7 1 4.2 4.2 0 0 0-7.2 3.9A12 12 0 0 1 3 3.6a4.2 4.2 0 0 0 1.3 5.6 4 4 0 0 1-1.9-.5 4.2 4.2 0 0 0 3.4 4.2 5 5 0 0 1-1.9.1 4.2 4.2 0 0 0 4 2.9A8.5 8.5 0 0 1 2 18a12 12 0 0 0 18.5-10.2A8 8 0 0 0 22 5Z"/></svg>
        </button>
        <button disabled aria-label="GitHub">
          <svg viewBox="0 0 24 24"><path d="M12 1.5a10.6 10.6 0 0 0-3.4 20.6v-2.4c-3 .7-3.7-1.3-3.7-1.3-.6-1.4-1.3-1.6-1.3-1.6-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.9 2.6 1.3 3.2 1 .1-.8.4-1.3.8-1.6-2.6-.3-5.1-1.2-5.1-5.3 0-1.2.4-2.2 1.1-3-.1-.3-.5-1.5.1-3 0 0 1-.4 3.3 1A11 11 0 0 1 15 6.4c2.3-1.4 3.3-1 3.3-1 .6 1.5.2 2.7.1 3 .7.8 1.1 1.8 1.1 3 0 4.1-2.5 5-5 5.3.4.4.8 1.1.8 2.2v3.2A10.6 10.6 0 0 0 12 1.5Z"/></svg>
        </button>
        <button disabled aria-label="YouTube">
          <svg viewBox="0 0 24 24"><path fillRule="evenodd" d="M4 4.8Q12 4 20 4.8Q23 5 23 12T20 19.2Q12 20 4 19.2Q1 19 1 12T4 4.8M10 8.5v7l6-3.5Z"/></svg>
        </button>
      </div>
      <div>Pomochan {version && "v" + version} · © {new Date().getFullYear()}</div>
      <div>{t("Created by")} Danny Burnell · Velika</div>
      <button className="contact" onClick={() => openUrl("mailto:" + contact).catch(() => setFailed(true))}>{contact}</button>
      {failed && <span>{t("Could not open your email app")}</span>}
      <details>
        <summary>{t("Privacy")}</summary>
        <p>{t("Pomochan stores settings, messages and copies of imported images on this device. Desktop notifications can display your messages on screen.")}</p>
      </details>
    </div>
  )
}
