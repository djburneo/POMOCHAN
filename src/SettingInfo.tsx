import { useContext, useRef } from "react"
import { Language } from "./language"

const tips = {
  protection: ["Reminder shows a brief popup. Fullscreen covers every monitor during short and long breaks. Use the close button or hold Escape for 3 seconds to skip.", "El recordatorio muestra un aviso breve. Pantalla completa cubre todos los monitores durante los descansos. Usa el botón de cierre o mantén Escape durante 3 segundos para saltar."],
  presets: ["Choose a routine. Editing a duration or the round count makes it Custom.", "Elige una rutina. Al cambiar una duración o las rondas, pasa a ser personalizada."],
  saved: ["Select a saved routine to load it. Use the dots beside its name to update, rename or delete it.", "Selecciona una rutina guardada. Usa los puntos junto al nombre para actualizarla, cambiar su nombre o eliminarla."],
  preparationMinutes: ["Run this countdown once before the first Pomodoro. Use the character icon to choose its popup.", "Esta cuenta se ejecuta una vez antes del primer Pomodoro. Usa el icono del personaje para elegir su aviso."],
  workMinutes: ["Set the length of each focus period, up to 60 minutes. Choose a character beside the time.", "Define cuánto dura cada periodo de concentración, hasta 60 minutos. Elige un personaje junto al tiempo."],
  shortBreakMinutes: ["Set how long to rest between Pomodoros when a long break is not due.", "Elige cuánto descansar entre Pomodoros cuando no toca un descanso largo."],
  longBreakMinutes: ["This longer rest replaces a short break after the number of rounds you choose.", "Este descanso sustituye al corto tras completar el número de rondas elegido."],
  pomodorosBeforeLongBreak: ["Choose how many Pomodoros come before a long break. Skipped Pomodoros count too.", "Elige cuántos Pomodoros preceden al descanso largo. Los que saltas también cuentan."],
  pomodoros: ["Start each Pomodoro automatically after preparation or a break. You still press Start to begin the session.", "Inicia cada Pomodoro tras la preparación o un descanso. Para comenzar la sesión, pulsa Iniciar."],
  breaks: ["Start short and long breaks automatically when a Pomodoro ends.", "Inicia los descansos cortos y largos al terminar un Pomodoro."],
  volume: ["Adjust all timer sounds together. Set this to zero to mute them.", "Ajusta todos los sonidos del temporizador. Usa cero para silenciarlos."],
  alarm: ["Choose the sound that plays when a phase ends.", "Elige el sonido que se reproduce al terminar una fase."],
  focus: ["Play a background sound while a Pomodoro is running. Pausing stops the sound.", "Reproduce un sonido de fondo durante el Pomodoro. Al pausar, el sonido se detiene."],
  ticking: ["Choose a repeating tick for focus periods. It can play alongside the focus sound.", "Elige un tictac para los Pomodoros. Puede sonar junto al sonido de concentración."],
  breakTicking: ["Choose a repeating tick for preparation and both types of break.", "Elige un tictac para la preparación y ambos tipos de descanso."],
  desktop: ["Show desktop notices when the next phase is waiting for you to press Start, even while you use another app.", "Muestra avisos cuando la siguiente fase espera que pulses Iniciar, incluso mientras usas otra aplicación."],
  minuteReminder: ["Show a desktop reminder with one minute left in a phase. It stays until the phase ends or you close it. Requires desktop notifications.", "Muestra un recordatorio cuando falta un minuto. Permanece hasta que termina la fase o lo cierras. Requiere las notificaciones de escritorio."],
  seconds: ["Choose how long a desktop notice stays visible before it closes. The one minute reminder stays until the phase ends.", "Elige cuánto tiempo permanece visible cada aviso de escritorio. El recordatorio de un minuto permanece hasta que termina la fase."],
  style: ["Use standard notifications, write your own messages or choose a simpler display.", "Usa avisos predeterminados, escribe tus propios mensajes o elige un diseño sencillo."],
  message: ["Write the desktop notification for this phase. Character popups have separate messages.", "Escribe el aviso de escritorio de esta fase. Los personajes usan mensajes independientes."],
  theme: ["System follows your device. Auto uses light mode from 7 AM to 7 PM in your selected time zone.", "Sistema sigue tu dispositivo. Automático usa el modo claro de 7 a 19 horas en tu zona horaria."],
  language: ["Choose the language for menus and notifications. Your own messages stay as written.", "Elige el idioma de los menús y avisos. Tus mensajes se conservan tal como los escribiste."],
  zone: ["Use your device time zone or choose another for notification times and automatic theme changes.", "Usa la zona horaria del dispositivo o elige otra para los avisos y el cambio automático de tema."],
  date: ["Choose the order of day, month and year in notifications.", "Elige el orden del día, mes y año en los avisos."],
  clock: ["Show notification times using a 12 or 24 hour clock.", "Muestra la hora de los avisos en formato de 12 o 24 horas."]
}

type Tip = keyof typeof tips

export default function SettingInfo({ name }: { name: Tip }) {
  const ref = useRef<HTMLSpanElement>(null)
  const text = tips[name][useContext(Language) === "Español" ? 1 : 0]
  return <span className="setting-info" role="img" aria-label={text}
    onClick={event => event.preventDefault()}
    onMouseEnter={event => {
      const tip = ref.current!
      const icon = event.currentTarget.getBoundingClientRect()
      tip.showPopover()
      const { width, height } = tip.getBoundingClientRect()
      tip.style.left = Math.max(8, Math.min(innerWidth - width - 8, icon.left + (icon.width - width) / 2)) + "px"
      tip.style.top = (icon.top > height + 12 ? icon.top - height - 8 : icon.bottom + 8) + "px"
    }}
    onMouseLeave={() => ref.current?.hidePopover()}>
    <svg viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="8" fill="currentColor" />
      <path d="M8 7v5M8 4v.25" stroke="var(--surface)" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
    <span ref={ref} popover="manual" role="tooltip">{text}</span>
  </span>
}
