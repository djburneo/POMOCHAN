import { useState } from "react"
import { Settings } from "./api"
import { useText } from "./language"

function TimeInput({ label, max, value, change }: {
  label: string
  max: number
  value: number
  change: (value: number) => void
}) {
  const [empty, setEmpty] = useState(false)
  return <input aria-label={label} type="number" min={0} max={max} value={empty ? "" : value}
    onFocus={e => e.target.select()} onBlur={() => setEmpty(false)}
    onChange={e => {
      setEmpty(!e.target.value)
      if (e.target.value) change(Math.min(max, Math.max(0, Math.floor(e.target.valueAsNumber))))
    }} />
}

export default function SessionControls({ settings, edit }: {
  settings: Settings
  edit: (next: Settings) => void
}) {
  const t = useText()
  const { sessionMinutes: duration } = settings
  const [previous, setPrevious] = useState(180)
  const unlimited = duration === 0
  const hours = Math.floor(duration / 60)
  const minutes = duration % 60
  return (
    <div className="session-controls">
      <div className="session-mode">
        <strong>{t("Session length")}</strong>
        <div>
          <button type="button" aria-pressed={unlimited} onClick={() => {
            if (duration > 0 && duration <= 1440) setPrevious(duration)
            edit({ ...settings, sessionMinutes: 0 })
          }}>{t("Unlimited")}</button>
          <button type="button" aria-pressed={!unlimited}
            onClick={() => unlimited && edit({ ...settings, sessionMinutes: previous })}>{t("Duration")}</button>
        </div>
      </div>
      {!unlimited && <div className="session-inputs">
        <div>
          <label><TimeInput label={t("Hours")} max={24} value={hours}
            change={h => edit({ ...settings, sessionMinutes: h === 24 ? 1440 : Math.max(1, h * 60 + minutes) })} /> h</label>
          <label><TimeInput label={t("Minutes")} max={59} value={minutes}
            change={m => edit({ ...settings, sessionMinutes: Math.min(1440, Math.max(1, hours * 60 + m)) })} /> min</label>
        </div>
      </div>}
    </div>
  )
}
