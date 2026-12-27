import { useEffect, useState } from "react"
import { invoke } from "@tauri-apps/api/core"
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow"
import type { Notice } from "./preferences"

export default function DesktopNotice() {
  const [notice, setNotice] = useState<Notice>()
  useEffect(() => {
    const stop = getCurrentWebviewWindow().listen<Notice>("notice:show", event => setNotice(event.payload))
    return () => { void stop.then(unlisten => unlisten()) }
  }, [])
  useEffect(() => {
    if (!notice) return
    const timeout = setTimeout(() => invoke("hide_notice"), notice.seconds * 1000)
    return () => clearTimeout(timeout)
  }, [notice])
  if (!notice) return null
  if (notice.style === "Custom") return (
    <button className={"custom-notification tone-" + notice.phase} onClick={() => invoke("hide_notice")}>
      <small>Pomochan · {notice.stamp}</small>
      <strong>{notice.title}</strong>
      <span>{notice.body}</span>
    </button>
  )
  const minimal = notice.style === "Minimalist"
  return (
    <button className="desktop-notice" data-minimal={minimal} onClick={() => invoke("hide_notice")}>
      {!minimal && <span className="notice-source">
        <img src="/characters/tomato.svg" alt="" />
        Pomochan
        <time>{notice.stamp}</time>
      </span>}
      <span className="notice-heading">
        <strong>{notice.title}</strong>
        {notice.detail && <span>{notice.detail}</span>}
      </span>
      {!minimal && <span className="notice-body">{notice.body}</span>}
    </button>
  )
}
