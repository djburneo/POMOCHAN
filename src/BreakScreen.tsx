import { useEffect, useRef, useState } from "react"
import { listen } from "@tauri-apps/api/event"
import { invoke } from "@tauri-apps/api/core"
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow"
import { api, BUILTINS, FullState, imageUrl, Snapshot } from "./api"
import { useText } from "./language"
import "./BreakScreen.css"

function leave() {
  void getCurrentWebviewWindow().close()
}

function skip() {
  void invoke("end_break").catch(leave)
}

export default function BreakScreen() {
  const t = useText()
  const [state, setState] = useState<FullState>()
  const [holding, hold] = useState(false)
  const [shown, setShown] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    let active = true
    const stop = listen<Snapshot>("timer:tick", event => {
      if (active) setState(current => current && { ...current, timer: event.payload })
    })
    api.getState().then(value => {
      if (active) setState(value)
    }).catch(leave)
    return () => {
      active = false
      void stop.then(remove => remove())
    }
  }, [])

  const timer = state?.timer
  const phase = timer?.phase
  const showing = timer?.running && (phase === "shortBreak" || phase === "longBreak")
  useEffect(() => {
    if (showing) void invoke("break_ready").then(() => setShown(true), leave)
  }, [showing])

  useEffect(() => {
    if (!timer) return
    if (!showing) return leave()
    const watchdog = setTimeout(leave, 6000)
    return () => clearTimeout(watchdog)
  }, [timer, showing])

  useEffect(() => {
    let id: number | undefined
    function cancel() {
      clearTimeout(id)
      id = undefined
      hold(false)
    }
    function down(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.repeat || id !== undefined) return
      hold(true)
      id = window.setTimeout(skip, 3000)
    }
    function up(event: KeyboardEvent) {
      if (event.key === "Escape") cancel()
    }
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    window.addEventListener("blur", cancel)
    return () => {
      clearTimeout(id)
      window.removeEventListener("keydown", down)
      window.removeEventListener("keyup", up)
      window.removeEventListener("blur", cancel)
    }
  }, [])

  if (!state || !timer || !phase || !showing) return null
  const image = state.images[phase]
  const message = image?.kind === "custom"
    ? state.characters.find(c => c.path === image.value)?.messages[phase]
    : t(BUILTINS.find(c => c.id === image?.value)?.messages[phase] ?? "Time to rest")
  const time = [Math.floor(timer.remainingSecs / 60), timer.remainingSecs % 60]
    .map(n => String(n).padStart(2, "0")).join(":")
  return <main className="break-screen" data-phase={phase} data-shown={shown}>
    <button className="break-close" aria-label={t("Skip break")} onClick={() => dialog.current?.showModal()}>×</button>
    <section>
      <span>{t(phase === "shortBreak" ? "Short break" : "Long break")}</span>
      {image && <img src={imageUrl(image)} alt="" draggable={false} />}
      <h1>{message || t("Time to rest")}</h1>
      <div role="timer">{time}</div>
    </section>
    <small data-holding={holding}>{t("Hold Escape for 3 seconds to skip")}</small>
    <dialog ref={dialog} aria-labelledby="break-question">
      <h2 id="break-question">{t("End your break early?")}</h2>
      <p>{time} {t("remaining")}</p>
      <button className="primary" onClick={() => dialog.current?.close()}>{t("Continue resting")}</button>
      <button onClick={skip}>{t("Skip break")}</button>
    </dialog>
  </main>
}
