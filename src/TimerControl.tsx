import { useText } from "./language"
import { useRef, useState, type ReactNode } from "react"
import { PHASE_LABELS, type Settings } from "./api"

export const fields = [
  { key: "workMinutes", phase: "work", label: PHASE_LABELS.work, min: 1, max: 60 },
  { key: "shortBreakMinutes", phase: "shortBreak", label: PHASE_LABELS.shortBreak, min: 1, max: 30 },
  { key: "longBreakMinutes", phase: "longBreak", label: PHASE_LABELS.longBreak, min: 1, max: 60 },
  { key: "pomodorosBeforeLongBreak", label: "Long break delay", min: 2, max: 6 },
] as const

export const preparationField = { key: "preparationMinutes", label: "Preparation", min: 1, max: 15 } as const

export function valid(value: number, min: number, max: number) {
  return Number.isInteger(value) && value >= min && value <= max
}

export default function TimerControl({ field, value, change, children, disabled = false }: {
  disabled?: boolean
  children?: ReactNode
  field: typeof fields[number] | typeof preparationField
  value: number
  change: (key: keyof Settings, value: number) => void
}) {
  const t = useText()
  const { key, min, max } = field
  const label = t(field.label)
  const previous = useRef(value)
  const unit = key === "pomodorosBeforeLongBreak" ? "" : " min"
  const [empty, setEmpty] = useState(false)
  function update(next: number) {
    setEmpty(false)
    change(key, Math.min(max, Math.max(min, next)))
  }

  const name = unit ? label + " " + t("minutes") : label + " " + t("in Pomodoros")

  return (
    <div className="timer-control">
      <div className="duration-row">
        <label htmlFor={key}>{label}{!unit && <span className="delay-unit"> {t("in Pomodoros")}</span>}</label>
        {children}
        <span className="timer-value">
          <input disabled={disabled} id={key} inputMode="numeric" role="spinbutton" aria-label={name}
            aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
            value={empty ? "" : value}
            onFocus={event => {
              previous.current = value
              event.target.select()
            }}
            onBlur={() => setEmpty(false)}
            onKeyDown={event => {
              switch (event.key) {
                case "Escape": update(previous.current)
                  break
                case "ArrowUp": update(value + 1)
                  break
                case "ArrowDown": update(value - 1)
                  break
                case "Home": update(min)
                  break
                case "End": update(max)
                  break
                default: return
              }
              event.preventDefault()
            }}
            onChange={event => {
              const text = event.target.value
              if (!text) setEmpty(true)
              else if (/^[0-9]+$/.test(text)) update(Number(text))
            }} />
          {unit}
        </span>
      </div>
      <input disabled={disabled} type="range" aria-label={name} min={min} max={max} value={value}
        style={{ backgroundSize: ((value - min) / (max - min)) * 100 + "% 4px, 100% 4px" }}
        onChange={event => change(key, event.target.valueAsNumber)} />
      <div className="timer-limits">
        <span>{min}{unit}</span>
        {key === "workMinutes" && value > 30 && (
          <span role="status">{t("💡 Remember to stand up and move regularly.")}</span>
        )}
        <span>{max}{unit}</span>
      </div>
    </div>
  )
}
export function matches(a: Settings, b: Settings) {
  return fields.every(({ key }) => a[key] === b[key])
}
