import { useEffect, useRef, useState } from "react"
import { api, Pace, Snapshot } from "./api"
import { useText } from "./language"
import { finishTime, Preferences } from "./preferences"
import Timeline, { duration } from "./Timeline"

export function SmartProgress({ timer }: { timer: Snapshot }) {
  const t = useText()
  const total = timer.plan.filter(s => s.phase === "work").length
  const round = timer.plan.slice(0, timer.index + 1).filter(s => s.phase === "work").length
  const remaining = timer.plan.slice(timer.index + 1).reduce((sum, s) => sum + s.seconds, timer.remainingSecs)
  const phase = { work: "Pomodoro", shortBreak: "Short break", longBreak: "Long break", preparation: "Preparation" }
  return <div className="smart-progress">
    <strong>✦ {t("Smart Session")} · {t(timer.pace!)}</strong>
    <span>{t(phase[timer.phase])} {round} {t("of")} {total}</span>
    <span>{duration(remaining)} {t("remaining")}</span>
  </div>
}

export default function SessionControls({ prefs, close, start, running, busy }: {
  prefs: Preferences
  close: () => void
  start: (minutes: number, pace: Pace) => Promise<void>
  running: boolean
  busy: boolean
}) {
  const t = useText()
  const dialog = useRef<HTMLDialogElement>(null)
  const [hours, setHours] = useState("2")
  const [minutes, setMinutes] = useState("0")
  const [pace, setPace] = useState<Pace>("Balanced")
  const [preview, setPreview] = useState<{ time: number, timer: Snapshot }>()
  const [error, setError] = useState("")
  const time = Number(hours) * 60 + Number(minutes)
  const valid = time > 0 && time <= 1440 && Number(minutes) < 60 &&
    [hours, minutes].every(value => /^\d{0,2}$/.test(value))
  const timer = valid && preview?.time === time && preview.timer.pace === pace ? preview.timer : null

  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  useEffect(() => {
    let active = true
    setError("")
    if (valid) api.plan(time, pace).then(timer => {
      if (active) setPreview({ time, timer })
    }).catch(e => { if (active) setError(String(e)) })
    return () => { active = false }
  }, [time, pace, valid])

  function input(label: string, value: string, update: (v: string) => void, max: number) {
    return <label><input type="number" aria-label={t(label)} min={0} max={max} value={value}
      onFocus={e => e.target.select()} onChange={e => update(e.target.value)}
      onBlur={() => update(value || "0")} />{label === "Hours" ? "h" : "min"}</label>
  }

  return <dialog className="smart-dialog" ref={dialog} aria-labelledby="smart-title"
    onCancel={event => { event.preventDefault()
      if (!busy) close()
    }}>
    <form onSubmit={async event => {
      event.preventDefault()
      if (!timer || busy) return
      try {
        await start(time, pace)
      } catch (e) {
        setError(String(e))
      }
    }}>
      <h2 id="smart-title">✦ {t("Smart Session")}</h2>
      <div className="session-line">
        <strong>{t("I want to work for")}</strong>
        <div className="session-inputs">
          {input("Hours", hours, setHours, 24)}
          {input("Minutes", minutes, setMinutes, 59)}
        </div>
      </div>
      <div className="session-mode" role="group" aria-label={t("Pace")}>
        {(["Gentle", "Balanced", "Intensive"] as const).map(option =>
          <button key={option} type="button" aria-pressed={pace === option}
            onClick={() => setPace(option)}>{t(option)}</button>)}
      </div>
      {!valid && <p role="alert">{t("Choose between 1 minute and 24 hours.")}</p>}
      {timer && <Plan prefs={prefs} timer={timer} time={time} />}
      {running && <p>{t("Your regular timer will pause when you start.")}</p>}
      {error && <p role="alert">{error}</p>}
      <footer>
        <button type="button" disabled={busy} onClick={close}>{t("Cancel")}</button>
        <button className="primary" disabled={busy || !timer}>{t("Start session")}</button>
      </footer>
    </form>
  </dialog>
}

function Plan({ prefs, timer, time }: { prefs: Preferences, timer: Snapshot, time: number }) {
  const t = useText()
  const [, refresh] = useState(0)
  useEffect(() => {
    const id = setInterval(() => refresh(n => n + 1), 1000)
    return () => clearInterval(id)
  }, [])
  const total = timer.plan.reduce((sum, item) => sum + item.seconds, 0)
  const focus = timer.plan.filter(s => s.phase === "work").reduce((sum, item) => sum + item.seconds, 0)
  const unused = time * 60 - total
  const finish = finishTime(prefs, total)
  return <section className="smart-plan" aria-live="polite">
    <div className="session-line"><strong>{t("Session")}</strong><strong>{duration(total)}</strong></div>
    <div className="session-line">
      <span>{t("Estimated finish")}</span>
      <span>{finish.time}{finish.tomorrow && " · " + t("Tomorrow")}</span>
    </div>
    <Timeline timer={timer} />
    {(["work", "shortBreak", "longBreak"] as const).map(phase => {
      const items = timer.plan.filter(item => item.phase === phase)
      const label = { work: "Pomodoro", shortBreak: "Short break", longBreak: "Long break" }[phase]
      const lengths = [...new Set(items.map(item => item.seconds))]
      return items.length ? <div className="session-line" key={phase}>
        <span data-phase={phase}>{t(label)}</span>
        <span>{lengths.map(seconds =>
          `${items.filter(item => item.seconds === seconds).length} × ${duration(seconds)}`).join(" + ")}</span>
      </div> : null
    })}
    <div className="session-line smart-totals">
      <span>{t("Focus")} {duration(focus)}</span>
      <span>{t("Rest")} {duration(total - focus)}</span>
      {unused > 0 && <span>{t("Unused")} {duration(unused)}</span>}
    </div>
  </section>
}
