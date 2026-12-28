import SettingInfo from "./SettingInfo"
import About from "./About"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { PHASES, type Snapshot } from "./api"
import { Preferences, sendNotice, timestamp } from "./preferences"
import { sample, sounds } from "./sounds"
import { Language, translate } from "./language"

const zones = ["System", "UTC", ...Intl.supportedValuesOf("timeZone").filter(zone => zone !== "UTC")]
const labels = {
  alarm: ["Alarm sound", "When a phase finishes"],
  focus: ["Focus sound", "During a running Pomodoro"],
  ticking: ["Pomodoro ticking sound", "During Pomodoros"],
  breakTicking: ["Break ticking sound", "During short and long breaks"]
}

interface Props {
  prefs: Preferences
  timer: Snapshot
  close: () => void
  children: React.ReactNode
  busy: boolean
  valid: boolean
  fullscreenBreaks: boolean
  timerChanged: boolean
  save: (p: Preferences, fullscreen: boolean) => Promise<void>
}

export default function Configuration({ fullscreenBreaks, timerChanged, prefs, timer, close, save, children, busy, valid }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [tab, setTab] = useState("Timer")
  const [p, set] = useState(prefs)
  const [fullscreen, setFullscreen] = useState(fullscreenBreaks)
  const [error, setError] = useState("")
  const [stamp, setStamp] = useState(timestamp(p))
  const t = translate(p.language)
  const dirty = fullscreen !== fullscreenBreaks || timerChanged || JSON.stringify(p) !== JSON.stringify(prefs)
  const invalid = p.style === "Custom" && PHASES.some(key => !p.messages[key].trim())
  useLayoutEffect(() => {
    const el = dialog.current!
    el.showModal()
    return () => el.close()
  }, [])
  useEffect(() => {
    setStamp(timestamp(p))
    const id = setInterval(() => setStamp(timestamp(p)), 1000)
    return () => clearInterval(id)
  }, [p])

  function choose(key: Exclude<keyof Preferences, "messages">, options: string[], label: string, hint = "") {
    return (
      <label className="pref-row">
        <span>{t(label)}<SettingInfo name={key} />{hint && <small>{t(hint)}</small>}</span>
        <select aria-label={t(label)} value={String(p[key])} onChange={event => {
          const value = event.target.value
          set({ ...p, [key]: key === "seconds" ? Number(value) : value })
          if (key === "breakTicking") sample("ticking", value, p.volume)
          else if (key === "alarm" || key === "focus" || key === "ticking") sample(key, value, p.volume)
        }}>
          {options.map(option => <option key={option} value={option}>
            {key === "seconds" ? option + " s" : key === "clock" ? (option === "12" ? "2:00 PM" : "14:00") : t(option.replace(/_/g, " "))}
          </option>)}
        </select>
      </label>
    )
  }

  function toggle(key: "desktop" | "minuteReminder", label: string) {
    return <label className="pref-row"><span>{t(label)}<SettingInfo name={key} /></span>
      <input role="switch" aria-label={t(label)} type="checkbox" checked={p[key]} disabled={key === "minuteReminder" && !p.desktop}
        onChange={event => set({ ...p, [key]: event.target.checked })} />
    </label>
  }

  async function test() {
    setError("")
    sample("alarm", p.alarm, p.volume)
    try {
      await sendNotice(p, "test", timer)
    } catch (e) {
      setError(String(e))
    }
  }

  return (
    <dialog className="configuration" ref={dialog} aria-labelledby="config-title"
      onCancel={event => { if (event.target !== event.currentTarget) return
        event.preventDefault()
        close() }}>
      <header>
        <h2 id="config-title">{t("Settings")}</h2>
        <button aria-label={t("Close")} onClick={close}>×</button>
      </header>
      <div className="config-tabs">
        {["Timer", "Notifications", "Application"].map(name =>
          <button key={name} aria-pressed={tab === name} onClick={() => setTab(name)}>{t(name)}</button>)}
      </div>
      <Language.Provider value={p.language}>
      <div className="config-body" key={tab}>
        {tab === "Timer" ? children : tab === "Application" ? <>
          <label className="pref-row">
            <span>{t("Break protection")}<SettingInfo name="protection" /></span>
            <select aria-label={t("Break protection")} value={fullscreen ? "Fullscreen" : "Reminder"}
              onChange={event => setFullscreen(event.target.value === "Fullscreen")}>
              <option value="Reminder">{t("Reminder")}</option>
              <option value="Fullscreen">{t("Fullscreen")}</option>
            </select>
          </label>
          {fullscreen && !fullscreenBreaks && <small>{t("This covers every screen during breaks. Hold Escape for 3 seconds to skip.")}</small>}
          {choose("theme", ["Light", "Dark", "System", "Auto"], "Color theme",
            p.theme === "Auto" ? "Light from 7 AM to 7 PM in your selected time zone" : "")}
          {choose("language", ["English", "Español"], "Language")}
          {choose("zone", zones, "Time zone")}
          {choose("date", ["DD/MM/YYYY", "MM/DD/YYYY", "YYYY/MM/DD"], "Date format")}
          {choose("clock", ["12", "24"], "Time format")}
          <div className="stamp"><small>{t("Notification timestamp")}</small><strong>{stamp}</strong></div>
        </> : <>
          <label className="volume"><span>{t("Volume")}<SettingInfo name="volume" /></span> <output>{p.volume}%</output>
            <input type="range" aria-label={t("Volume")} min={0} max={100} value={p.volume}
              onChange={event => {
                const volume = event.target.valueAsNumber
                set({ ...p, volume })
                sample("alarm", p.alarm === "None" ? "Bell" : p.alarm, volume)
              }} />
          </label>
          {(Object.keys(labels) as (keyof typeof labels)[]).map(key => (
            <div className="sound-row" key={key}>
              {choose(key, sounds[key === "breakTicking" ? "ticking" : key], labels[key][0], labels[key][1])}
              <button disabled={p[key] === "None" || !p.volume} aria-label={t("Preview") + " " + t(labels[key][0])}
                onClick={() => sample(key === "breakTicking" ? "ticking" : key, p[key], p.volume)}>▶</button>
            </div>
          ))}
          {toggle("desktop", "Desktop notifications")}
          {toggle("minuteReminder", "Notify with one minute left")}
          {choose("seconds", ["3", "5", "10", "15", "30"], "Hide notifications after")}
          {choose("style", ["Default", "Custom", "Minimalist"], "Notification style")}
          {p.style === "Custom" && PHASES.map(key => (
            <label className="custom-notice" key={key}>
              <span>{t({ work: "Pomodoro", shortBreak: "Short break", longBreak: "Long break" }[key])}<SettingInfo name="message" /></span>
              <input aria-label={t({ work: "Pomodoro", shortBreak: "Short break", longBreak: "Long break" }[key])} required maxLength={80} value={p.messages[key]} aria-invalid={!p.messages[key].trim()}
                onChange={event => set({ ...p, messages: { ...p.messages, [key]: event.target.value } })} />
            </label>
          ))}
          <button className="test-notice" disabled={invalid} onClick={test}>{t("Send test notification")}</button>
        </>}
        {tab === "Application" && <About language={p.language} />}
      </div>
      </Language.Provider>
      {invalid && <small role="alert">{t("Enter all three notification messages")}</small>}
      {error && <small role="alert">{error}</small>}
      <footer>
        <button onClick={close}>{t("Cancel")}</button>
        <button className="primary" disabled={!dirty || invalid || !valid || busy} onClick={async () => {
          try {
            await save(p, fullscreen)
            close()
          } catch (e) {
            setError(String(e))
          }
        }}>{t("Save")}</button>
      </footer>
    </dialog>
  )
}
