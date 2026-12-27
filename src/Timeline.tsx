import { useEffect, useRef, useState } from "react"
import { Snapshot } from "./api"
import { useText } from "./language"

export function duration(seconds: number) {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor(seconds / 60) % 60
  const s = seconds % 60
  return [h && h + " h", m && m + " min", s && s + " s"].filter(Boolean).join(" ") || "0 min"
}

const labels = { preparation: "Preparation", work: "Pomodoro", shortBreak: "Short break", longBreak: "Long break" }

export default function Timeline({ timer }: { timer: Snapshot }) {
  const t = useText()
  const [hover, inspect] = useState<{ index: number, position: number } | null>(null)
  const { plan, index } = timer
  const remainingSecs = timer.phase === plan[index].phase ? timer.remainingSecs : plan[index].seconds
  const total = plan.reduce((sum, segment) => sum + segment.seconds, 0)
  const elapsed = plan.slice(0, index + 1).reduce((sum, segment) => sum + segment.seconds, 0) - remainingSecs
  const progress = total ? elapsed / total : 0
  const selected = hover && plan[hover.index] ? hover.index : index
  const segment = plan[selected]
  const number = plan.slice(0, selected + 1).filter(item => item.phase === segment.phase).length
  const label = t(labels[segment.phase]) + (segment.phase === "preparation" ? "" : " " + number)
  const description = label + " · " + duration(segment.seconds)
  const position = (hover?.position ?? progress) * 100 + "%"

  return (
    <div className="rail" role="progressbar" tabIndex={0} aria-label={t(timer.unlimited ? "Cycle" : "Session")}
      aria-valuenow={Math.floor(progress * 100)} aria-valuetext={description}
      onPointerLeave={() => inspect(null)} onBlur={() => inspect(null)}
      onFocus={() => inspect({ index, position: progress })}
      onKeyDown={event => {
        if (event.key === "Escape") inspect(null)
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return
        event.preventDefault()
        const next = Math.max(0, Math.min(plan.length - 1, selected + (event.key === "ArrowLeft" ? -1 : 1)))
        const start = plan.slice(0, next).reduce((sum, item) => sum + item.seconds, 0)
        inspect({ index: next, position: (start + plan[next].seconds / 2) / total })
      }}>
      {plan.map((item, i) => (
        <span key={i} data-phase={item.phase} style={{ flex: item.seconds }} data-active={hover && selected === i}
          onPointerMove={event => {
            const rect = event.currentTarget.parentElement!.getBoundingClientRect()
            inspect({ index: i, position: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) })
          }}>
          <i style={{ backgroundSize: (i < index ? 100 : i === index && item.seconds ? 100 * (1 - remainingSecs / item.seconds) : 0) + "% 100%" }} />
        </span>
      ))}
      <b style={{ left: progress * 100 + "%" }} />
      {hover && <div className="inspection" style={{ left: position, transform: `translateX(-${position})` }}>
        {description}
      </div>}
    </div>
  )
}

export function Completion({ timer, finish, reset }: { timer: Snapshot, finish: () => void, reset: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const t = useText()
  useEffect(() => { dialog.current?.showModal() }, [])
  const focus = timer.plan.reduce((n, s) => n + (s.phase === "work" ? s.spent : 0), 0)
  const rest = timer.plan.reduce((n, s) => n + (s.phase === "shortBreak" || s.phase === "longBreak" ? s.spent : 0), 0)
  return (
    <dialog className="completion" ref={dialog} onCancel={finish} aria-labelledby="complete-title">
      <h2 id="complete-title">{t("Session complete")}</h2>
      <p>{timer.completed} {t("Pomodoros")}</p>
      <p>{t("Focus")} {duration(focus)} · {t("Rest")} {duration(rest)}</p>
      <div className="session-line">
        <button onClick={finish}>{t("Finish")}</button>
        <button className="primary" onClick={reset}>{t("New session")}</button>
      </div>
    </dialog>
  )
}
