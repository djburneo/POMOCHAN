import { useEffect, useState } from "react"
import { invoke } from "@tauri-apps/api/core"
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow"
import type { Snapshot } from "./api"
import type { Notice } from "./preferences"
import { useText } from "./language"

export default function DesktopNotice() {
  const t = useText()
  const [notice, setNotice] = useState<Notice>()
  const [leaving, setLeaving] = useState(false)
  const [count, setCount] = useState(0)
  useEffect(() => {
    const stop = getCurrentWebviewWindow().listen<Notice>("notice:show", event => {
      setNotice(event.payload)
      setLeaving(false)
      setCount(n => n + 1)
    })
    return () => { void stop.then(unlisten => unlisten()) }
  }, [])
  useEffect(() => {
    if (!notice) return
    if (notice.sticky) {
      const stop = getCurrentWebviewWindow().listen<Snapshot>("timer:tick", ({ payload: timer }) => {
        const active = timer.status === "running" || timer.status === "paused"
        if (!active || timer.phase !== notice.phase || timer.remainingSecs > 60) {
          setNotice(current => current === notice ? { ...notice, sticky: false, seconds: 0.5 } : current)
        }
      })
      return () => { void stop.then(unlisten => unlisten()) }
    }
    const timeout = setTimeout(() => setLeaving(true), notice.seconds * 1000)
    return () => clearTimeout(timeout)
  }, [notice])
  useEffect(() => {
    if (!leaving) return
    const timeout = setTimeout(() => {
      setNotice(undefined)
      setLeaving(false)
      void invoke("hide_notice")
    }, 220)
    return () => clearTimeout(timeout)
  }, [leaving])
  if (!notice) return null
  const hide = () => setLeaving(true)
  const close = <button className="notice-close" aria-label={t("Close")} onClick={event => {
    event.stopPropagation()
    hide()
  }}>×</button>
  if (notice.style === "Custom") return (
    <div key={count} className={"custom-notification tone-" + notice.phase} data-leaving={leaving} onClick={hide}>
      <small>Pomochan · {notice.detail}</small>
      <strong>{notice.title}</strong>
      <span>{[notice.body, notice.time].filter(Boolean).join(" · ")}</span>
      {close}
    </div>
  )
  const minimal = notice.style === "Minimalist"
  return (
    <div key={count} className="desktop-notice" data-minimal={minimal} data-leaving={leaving} onClick={hide}>
      {!minimal && <span className="notice-source">
        <img src="/characters/tomato.svg" alt="" />
        Pomochan
        <span>{notice.detail}</span>
      </span>}
      <span className="notice-heading">
        <strong>{notice.title}</strong>
        <span>{minimal ? notice.detail : notice.time}</span>
      </span>
      {!minimal && notice.body && <span className="notice-body">{notice.body}</span>}
      {close}
    </div>
  )
}
