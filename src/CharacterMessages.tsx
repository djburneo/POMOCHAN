import { useText } from "./language"
import { Messages, Stage, PHASE_LABELS, STAGES } from "./api"

interface Props {
  phase: Stage
  name: string
  messages: Messages
  custom: boolean
  busy: boolean
  edit: (messages: Messages) => void
  remove: () => void
  preview: () => void
}

export default function CharacterMessages({ phase, name, messages, custom, busy, edit, remove, preview }: Props) {
  const t = useText()
  return (
    <aside className="character-panel">
      <header>
        <h3>{name}</h3>
        {custom && <button disabled={busy} onClick={remove}>{t("Delete")}</button>}
      </header>
      {custom && <small>{t("Messages are shared wherever you use this character.")}</small>}
      <div className="message-list">
        {STAGES.map(key => (
          <div key={key} className="character-line" data-active={phase === key ? key : undefined}
            aria-current={phase === key}>
            <strong>{t(PHASE_LABELS[key])}</strong>
            {custom ? (
              <>
                <textarea rows={2} aria-label={t(PHASE_LABELS[key]) + " " + t("message")} maxLength={100}
                  disabled={busy} value={messages[key]} aria-invalid={!messages[key].trim()}
                  onChange={event => edit({ ...messages, [key]: event.target.value.replace(/[\r\n]+/g, " ") })} />
                <small>{messages[key].trim() ? messages[key].length + " / 100" : t("Enter a message")}</small>
              </>
            ) : <span>{t(messages[key])}</span>}
          </div>
        ))}
      </div>
      <button disabled={busy || !messages[phase].trim()} onClick={preview}>{t("Preview popup")}</button>
    </aside>
  )
}
