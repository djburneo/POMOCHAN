import { useText } from "./language"
import { useState } from "react"
import { FullState, Phase, PHASES, imageUrl } from "./api"
import ImageStore from "./ImageStore"
import TimerControl, { fields, preparationField } from "./TimerControl"
import TimerPresets from "./TimerPresets"
import SessionControls from "./SessionControls"
import { changed, Draft, validSettings } from "./routine"
import "./TimerSettings.css"

export default function TimerSettings({ state, onChange, routine, edit, busy }: {
  state: FullState
  onChange: (state: FullState) => void
  routine: Draft
  edit: (next: Draft) => void
  busy: boolean
}) {
  const t = useText()
  const [phase, setPhase] = useState<Phase | null>(null)
  const { settings: draft, images, autoStart, edits } = routine
  const [lastPrep, setLastPrep] = useState(1)
  const prep = draft.preparationMinutes
  const validDraft = validSettings(draft)
  const dirty = changed(routine, state)
  const active = state.timer.status !== "idle"
  const nextSession = active && (draft.sessionMinutes !== state.settings.sessionMinutes ||
    draft.preparationMinutes !== state.settings.preparationMinutes)
  const hint = nextSession || state.timer.status === "complete" ? "Session length and preparation apply on reset." :
    state.timer.status === "idle" ? "Preview only. Save to keep these changes." :
    state.timer.waiting ? "Saving updates this phase without starting it." :
    "This countdown stays unchanged. New settings apply to upcoming phases."

  function updateLibrary(next: FullState) {
    const updated = { ...images }
    const pending = { ...edits }
    for (const key of PHASES) {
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
        <TimerPresets draft={{ settings: draft, images, autoStart }} valid={validDraft} presets={state.presets}
          select={preset => {
            edit({ settings: preset.settings, images: preset.images ?? images,
              autoStart: preset.autoStart ?? autoStart, edits })
          }} onChange={onChange} />
        <div className="timer-fields">
          <TimerControl field={preparationField} value={prep || lastPrep} disabled={!prep}
            change={(_, preparationMinutes) => edit({ ...routine, settings: { ...draft, preparationMinutes } })}>
            <input type="checkbox" role="switch" aria-label={t("Preparation")} checked={prep > 0}
              onChange={event => {
                if (prep) setLastPrep(prep)
                edit({ ...routine, settings: { ...draft, preparationMinutes: event.target.checked ? lastPrep : 0 } })
              }} />
          </TimerControl>
          {fields.map(field => {
            const target = "phase" in field ? field.phase : null
            const image = target && images[target]
            return (
              <TimerControl key={field.key} field={field} value={draft[field.key]}
                change={(key, value) => edit({ ...routine, settings: { ...draft, [key]: value } })}>
                {target && (
                  <button type="button" className="character-picker" aria-haspopup="dialog"
                    aria-label={t("Choose character") + " · " + t(field.label)}
                    title={t(image ? "Change character" : "Choose character")}
                    onClick={() => setPhase(target)}>
                    {image ? <img src={imageUrl(image)} alt="" /> : "+"}
                  </button>
                )}
              </TimerControl>
            )
          })}
        </div>
        <SessionControls settings={draft} edit={settings => edit({ ...routine, settings })} />
        <div className="auto-options">
          {(["pomodoros", "breaks"] as const).map(key => (
            <label key={key}>
              {t("Auto start " + key)}
              <input type="checkbox" role="switch" checked={autoStart[key]}
                onChange={event => {
                  edit({ ...routine, autoStart: { ...autoStart, [key]: event.target.checked } })
                }} />
            </label>
          ))}
        </div>
        {dirty && <p role="status">{t(hint)}</p>}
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
