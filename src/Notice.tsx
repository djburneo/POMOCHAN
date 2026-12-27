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
  return (
    <button className={"desktop-notice tone-" + notice.phase} onClick={() => invoke("hide_notice")}>
      {!notice.minimal && <small>Pomochan · {notice.stamp}</small>}
      <strong>{notice.title}</strong>
      {!notice.minimal && <span>{notice.body}</span>}
    </button>
  )
}
