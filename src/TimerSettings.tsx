import SettingInfo from "./SettingInfo"
import { useText } from "./language"
import { useState } from "react"
import { FullState, Stage, STAGES, imageUrl } from "./api"
import ImageStore from "./ImageStore"
import TimerControl, { fields, preparationField } from "./TimerControl"
import TimerPresets from "./TimerPresets"
import { Draft, validSettings } from "./routine"
import "./TimerSettings.css"

export default function TimerSettings({ state, onChange, routine, edit, busy }: {
  state: FullState
  onChange: (state: FullState) => void
  routine: Draft
  edit: (next: Draft) => void
  busy: boolean
}) {
  const t = useText()
  const [phase, setPhase] = useState<Stage | null>(null)
  const { settings: draft, images, autoStart, edits } = routine
  const [lastPrep, setLastPrep] = useState(1)
  const prep = draft.preparationMinutes
  const validDraft = validSettings(draft)
  function characterPicker(target: Stage, label: string) {
    const image = images[target]
    return <button type="button" className="character-picker" aria-haspopup="dialog"
      aria-label={t("Choose character") + " · " + t(label)}
      title={t(image ? "Change character" : "Choose character")}
      onClick={() => setPhase(target)}>
      {image ? <img src={imageUrl(image)} alt="" /> : "+"}
    </button>
  }

  function updateLibrary(next: FullState) {
    const updated = { ...images }
    const pending = { ...edits }
    for (const key of STAGES) {
      const image = images[key]
      if (image?.kind === "custom" && !next.characters.some(c => c.path === image.value)) {
        updated[key] = next.images[key]
      }
    }
    for (const path of Object.keys(pending)) {
      if (!next.characters.some(c => c.path === path)) delete pending[path]
    }
    edit({ ...routine, images: updated, edits: pending })
    onChange(next)
  }

  return (
    <>
    <section className={"timer-settings tone-" + state.timer.phase}>
      <fieldset disabled={busy}>
        <TimerPresets choice={routine.choice} draft={{ settings: draft, images, autoStart }} valid={validDraft} presets={state.presets}
          select={preset => {
            edit({ ...routine, choice: preset.name, settings: preset.settings, images: preset.images ?? images,
              autoStart: preset.autoStart ?? autoStart, edits })
          }} onChange={onChange} />
        <div className="timer-fields">
          <TimerControl field={preparationField} value={prep || lastPrep} disabled={!prep}
            change={(_, preparationMinutes) => edit({ ...routine, choice: "", settings: { ...draft, preparationMinutes } })}>
            <input type="checkbox" role="switch" aria-label={t("Preparation")} checked={prep > 0}
              onChange={event => {
                if (prep) setLastPrep(prep)
                edit({ ...routine, choice: "", settings: { ...draft, preparationMinutes: event.target.checked ? lastPrep : 0 } })
              }} />
            {characterPicker("preparation", preparationField.label)}
          </TimerControl>
          {fields.map(field => {
            const target = "phase" in field ? field.phase : null
            return (
              <TimerControl key={field.key} field={field} value={draft[field.key]}
                change={(key, value) => edit({ ...routine, choice: "", settings: { ...draft, [key]: value } })}>
                {target && characterPicker(target, field.label)}
              </TimerControl>
            )
          })}
        </div>
        <div className="auto-options">
          {(["pomodoros", "breaks"] as const).map(key => (
            <label key={key}>
              <span>{t("Auto start " + key)}<SettingInfo name={key} /></span>
              <input type="checkbox" role="switch" aria-label={t("Auto start " + key)} checked={autoStart[key]}
                onChange={event => {
                  edit({ ...routine, autoStart: { ...autoStart, [key]: event.target.checked } })
                }} />
            </label>
          ))}
        </div>
        <div className="timer-actions">
          <button disabled={!validDraft} form="preset-create">{t("Save as preset")}</button>
        </div>
      </fieldset>
    </section>
    {phase && <ImageStore phase={phase} state={{ ...state, images,
      characters: state.characters.map(c => ({ ...c, messages: edits[c.path] ?? c.messages })) }}
      onChange={updateLibrary} close={() => setPhase(null)}
      apply={(image, messages) => edit({ ...routine, images: { ...images, [phase]: image },
        edits: image && messages ? { ...edits, [image.value]: messages } : edits })} />}
    </>
  )
}
