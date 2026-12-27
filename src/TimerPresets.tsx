import { useText } from "./language"
import { useRef, useState } from "react"
import { api, FullState, Preset, PHASES, sameImage, imageUrl } from "./api"
import { fields, matches } from "./TimerControl"

const defaults: Preset[] = [
  { name: "Quick focus", settings: { sessionMinutes: 0, preparationMinutes: 0, workMinutes: 15, shortBreakMinutes: 3, longBreakMinutes: 10, pomodorosBeforeLongBreak: 4 } },
  { name: "Classic", settings: { sessionMinutes: 0, preparationMinutes: 0, workMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15, pomodorosBeforeLongBreak: 4 } },
  { name: "Deep work", settings: { sessionMinutes: 0, preparationMinutes: 0, workMinutes: 50, shortBreakMinutes: 10, longBreakMinutes: 30, pomodorosBeforeLongBreak: 3 } },
]

type Action = "Create" | "Manage" | "Rename" | "Update" | "Delete"

type Routine = Pick<FullState, "settings" | "autoStart" | "images">

function sameRoutine(preset: Preset, draft: Routine) {
  return matches(preset.settings, draft.settings) &&
    preset.settings.sessionMinutes === draft.settings.sessionMinutes &&
    preset.settings.preparationMinutes === draft.settings.preparationMinutes &&
    preset.autoStart?.pomodoros === draft.autoStart.pomodoros &&
    preset.autoStart.breaks === draft.autoStart.breaks &&
    PHASES.every(key => sameImage(preset.images?.[key] ?? null, draft.images[key]))
}

export default function TimerPresets({ draft, valid, presets, select, onChange }: {
  draft: Routine
  valid: boolean
  presets: Preset[]
  select: (preset: Preset) => void
  onChange: (state: FullState) => void
}) {
  const t = useText()
  const dialog = useRef<HTMLDialogElement>(null)
  const [action, setAction] = useState<Action>("Create")
  const [index, setIndex] = useState(-1)
  const [name, setName] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [preferred, setPreferred] = useState("")
  const current = presets[index]
  const naming = action === "Create" || action === "Rename"
  const preview = action === "Update" || !current ? draft : current
  const all = [...defaults, ...presets]
  const duplicate = all.some(p => p !== current && p.name.toLowerCase() === name.trim().toLowerCase())
  const matching = all.filter(p => p.images && p.autoStart
    ? sameRoutine(p, draft)
    : matches(p.settings, draft.settings))
  const selected = matching.find(p => p.name === preferred) ?? matching.find(p => p.images && p.autoStart) ?? matching[0]

  function open(i = -1) {
    setIndex(i)
    setName(presets[i]?.name ?? "")
    setError("")
    setAction(i < 0 ? "Create" : "Manage")
    dialog.current?.showModal()
  }

  async function confirm() {
    const next = [...presets]
    const title = name.trim()
    if (action === "Create") next.push({ name: title, ...draft })
    if (action === "Rename") next[index] = { ...current, name: title }
    if (action === "Update") next[index] = { ...current, ...draft }
    if (action === "Delete") next.splice(index, 1)
    setBusy(true)
    try {
      onChange(await api.savePresets(next))
      if (action !== "Delete") setPreferred(title)
      dialog.current?.close()
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }

  function chip(preset: Preset, custom = false) {
    const { name, settings: s } = preset
    const title = [custom ? name : t(name), ...fields.map(({ key, label }) =>
      t(label) + " " + s[key] + (key === "pomodorosBeforeLongBreak" ? " Pomodoros" : " min")
    )].join(" · ")
    return (
      <button type="button" key={name} title={title} aria-label={title}
        aria-pressed={selected === preset} className={selected === preset ? "primary" : ""}
        onClick={() => { setPreferred(name)
          select(custom ? preset : { ...preset, settings: { ...s,
            sessionMinutes: draft.settings.sessionMinutes, preparationMinutes: draft.settings.preparationMinutes } }) }}>
        {custom ? name : t(name) + " " + s.workMinutes + " / " + s.shortBreakMinutes}
      </button>
    )
  }

  return (
    <>
      <form id="preset-create" onSubmit={event => { event.preventDefault(); open() }}>
        <h3>{t("Quick presets")}</h3>
        <div className="preset-list">
          {defaults.map(p => chip(p))}
          <button disabled={!valid}>{t("+ New")}</button>
        </div>
      </form>
      {presets.length > 0 && <div>
        <h3>{t("My presets")}</h3>
        <div className="preset-list">
          {presets.map((p, i) => (
            <div className="preset-pair" key={p.name}>
              {chip(p, true)}
              <button aria-label={t("Manage") + " " + p.name} onClick={() => open(i)}>⋯</button>
            </div>
          ))}
        </div>
      </div>}
      <dialog ref={dialog} aria-labelledby="preset-heading" onCancel={event => {
        if (busy) event.preventDefault()
      }}>
        <form onSubmit={event => { event.preventDefault(); void confirm() }}>
          <h2 id="preset-heading">{action === "Create" ? t("Save as preset") : t(action) + " " + current?.name}</h2>
          {naming && <label>{t("Preset name")}
            <input autoFocus required value={name} onChange={event => setName(event.target.value)} />
          </label>}
          {naming && duplicate && <small role="alert">{t("This name is already in use")}</small>}
          {action === "Update" && <p>{t("Replace the saved values with these settings?")}</p>}
          {action === "Delete" && <p>{t("Remove this preset permanently?")}</p>}
          <dl>
            {fields.map(field => {
              const phase = "phase" in field ? field.phase : null
              const image = phase && preview.images?.[phase]
              return <div key={field.key}>
                <dt>{t(field.label)}</dt>
                <dd>
                  {phase && preview.images && (image
                    ? <img src={imageUrl(image)} alt={t("Character")} />
                    : <span>–</span>)}
                  {preview.settings[field.key]}{phase ? " min" : " Pomodoros"}
                </dd>
              </div>
            })}
            <div><dt>{t("Session length")}</dt><dd>{preview.settings.sessionMinutes ? preview.settings.sessionMinutes + " min" : t("Unlimited")}</dd></div>
            <div><dt>{t("Preparation")}</dt><dd>{preview.settings.preparationMinutes} min</dd></div>
            {preview.autoStart && (["pomodoros", "breaks"] as const).map(key => (
              <div key={key}>
                <dt>{t("Auto start " + key)}</dt>
                <dd>{t(preview.autoStart?.[key] ? "On" : "Off")}</dd>
              </div>
            ))}
          </dl>
          {!preview.images && <p>{t("Timing only. Update to include characters and auto start.")}</p>}
          {error && <small role="alert">{error}</small>}
          <div className="preset-options">
            {action === "Manage" && <>
              <button type="button" onClick={() => setAction("Rename")}>{t("Rename")}</button>
              <button type="button" disabled={!valid || sameRoutine(current, draft)}
                onClick={() => setAction("Update")}>{t("Update")}</button>
              <button type="button" onClick={() => setAction("Delete")}>{t("Delete")}</button>
            </>}
            <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>{t("Cancel")}</button>
            {action !== "Manage" && <button className="primary"
              disabled={busy || (naming && (!name.trim() || duplicate))}>{t(busy ? "Saving…" : action)}</button>}
          </div>
        </form>
      </dialog>
    </>
  )
}
