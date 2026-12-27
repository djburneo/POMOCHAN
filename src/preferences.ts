import { useEffect, useState } from "react"
import { invoke } from "@tauri-apps/api/core"
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow"
import type { Stage, Snapshot } from "./api"
import { playLoop, sample } from "./sounds"
import { translate } from "./language"

export const defaults = {
  volume: 40, alarm: "Bell", focus: "None", ticking: "None", breakTicking: "None",
  desktop: true, minute: false, seconds: 5, style: "Default",
  messages: { work: "Time to focus!", shortBreak: "Take a short break!", longBreak: "Enjoy a longer break!" },
  theme: "Light", language: "English", zone: "System", date: "DD/MM/YYYY", clock: "24"
}

export type Preferences = typeof defaults
export const storageKey = "pomochan.preferences"
export function readPreferences(): Preferences {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(storageKey) ?? "{}") }
  } catch {
    return defaults
  }
}

export function usePreferences() {
  const [prefs, set] = useState(readPreferences)
  useEffect(() => {
    const sync = () => set(readPreferences())
    window.addEventListener("storage", sync)
    return () => window.removeEventListener("storage", sync)
  }, [])
  useEffect(() => {
    const system = matchMedia("(prefers-color-scheme: dark)")
    const apply = () => {
      const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", timeZone: zone(prefs) }).format(new Date()))
      const dark = prefs.theme === "System" ? system.matches : prefs.theme === "Auto" ? hour < 7 || hour >= 19 : prefs.theme === "Dark"
      document.documentElement.dataset.theme = dark ? "dark" : "light"
      document.documentElement.lang = prefs.language === "Español" ? "es" : "en"
    }
    apply()
    system.addEventListener("change", apply)
    const id = window.setInterval(apply, 60000)
    return () => {
      clearInterval(id)
      system.removeEventListener("change", apply)
    }
  }, [prefs.theme, prefs.zone, prefs.language])
  return { prefs, save: (value: Preferences) => {
    localStorage.setItem(storageKey, JSON.stringify(value))
    set(value)
  } }
}

function zone(p: Preferences) {
  return p.zone === "System" ? undefined : p.zone
}

export function timestamp(p: Preferences) {
  const now = new Date()
  const parts = new Intl.DateTimeFormat("en", { timeZone: zone(p), day: "2-digit", month: "2-digit", year: "numeric" }).formatToParts(now)
  const value = (type: string) => parts.find(part => part.type === type)!.value
  const date = p.date.replace("YYYY", value("year")).replace("MM", value("month")).replace("DD", value("day"))
  const time = new Intl.DateTimeFormat(p.clock === "12" ? "en-US" : "en-GB", {
    timeZone: zone(p), hour: "2-digit", minute: "2-digit"
  }).format(now)
  return date + " · " + time
}

export interface Notice {
  title: string
  detail: string
  body: string
  stamp: string
  seconds: number
  style: string
  phase: Stage
}

type EventKind = "start" | "end" | "minute" | "test"

export function sendNotice(p: Preferences, kind: EventKind, timer: Snapshot) {
  const t = translate(p.language)
  const phase = timer.phase
  const name = t({ preparation: "Preparation", work: "Pomodoro", shortBreak: "Short break", longBreak: "Long break" }[phase])
  const status = kind === "minute" ? "One minute left" : kind === "test" ? "Test notification" : timer.waiting ? "Ready" : "Started"
  const finished = timer.status === "complete" && kind !== "test"
  const custom = p.style === "Custom"
  const title = finished ? t("Session complete") : custom ? name + " · " + t(status) : name
  const detail = finished || custom ? "" : t(status)
  const body = finished ? timer.completed + " " + t("Pomodoros completed") : kind === "minute" ? t("Wrap up this phase.") :
    custom && phase !== "preparation" ? p.messages[phase].trim() :
    (timer.waiting && kind !== "test" ? t("Press Start to begin") + " · " : "") + timer.totalSecs / 60 + " min"
  const notice: Notice = { title, detail, body, stamp: timestamp(p), seconds: p.seconds, style: p.style, phase }
  return invoke<void>("show_notice", { notice })
}

export function useTimerAudio(timer: Snapshot | undefined, prefs: Preferences, error: (message: string) => void) {
  const running = timer?.running
  const phase = timer?.phase
  useEffect(() => {
    if (running && phase === "work") return playLoop("focus", prefs.focus, prefs.volume)
  }, [running, phase, prefs.focus, prefs.volume])
  const ticking = phase === "work" ? prefs.ticking : prefs.breakTicking
  useEffect(() => {
    if (running) return playLoop("ticking", ticking, prefs.volume)
  }, [running, ticking, prefs.volume])
  useEffect(() => {
    let active = true
    const stop = getCurrentWebviewWindow().listen<[EventKind, Snapshot]>("timer:notice", ({ payload: [kind, snapshot] }) => {
      if (!active) return
      const p = readPreferences()
      if (kind === "end") sample("alarm", p.alarm, p.volume)
      if (p.desktop && (kind !== "minute" || p.minute)) {
        void sendNotice(p, kind, snapshot).catch(e => error(String(e)))
      }
    })
    return () => {
      active = false
      void stop.then(unlisten => unlisten())
    }
  }, [error])
}
