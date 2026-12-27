import { Preset, FullState, Messages, STAGES, sameImage, Settings } from "./api"
import { fields, matches, valid } from "./TimerControl"

export type Draft = Pick<FullState, "settings" | "images" | "autoStart"> & { edits: Record<string, Messages>, choice?: string }

export function fromState({ settings, images, autoStart }: FullState): Draft {
  const draft = { settings, images, autoStart, edits: {} }
  try {
    const cache = JSON.parse(localStorage.getItem("pomochan.routine") ?? "null")
    if (!cache?.settings || timingChanged(cache.settings, settings)) return draft
    return { ...draft, choice: cache.choice }
  } catch {
    return draft
  }
}

export function remember(draft: Draft) {
  const { settings, choice } = draft
  try {
    localStorage.setItem("pomochan.routine", JSON.stringify({ settings, choice }))
  } catch {
    return
  }
}

export function validSettings(s: Settings) {
  return (!s.sessionMinutes || s.workMinutes <= s.sessionMinutes) && fields.every(({ key, min, max }) => valid(s[key], min, max)) &&
    valid(s.sessionMinutes, 0, 1440) && valid(s.preparationMinutes, 0, 15)
}

export function timingChanged(a: Settings, b: Settings) {
  return !matches(a, b) || a.sessionMinutes !== b.sessionMinutes ||
    a.preparationMinutes !== b.preparationMinutes
}

export function changed(d: Draft, s: FullState) {
  return timingChanged(d.settings, s.settings) ||
    STAGES.some(key => !sameImage(d.images[key], s.images[key])) ||
    d.autoStart.pomodoros !== s.autoStart.pomodoros || d.autoStart.breaks !== s.autoStart.breaks ||
    Object.entries(d.edits).some(([path, messages]) => {
      const saved = s.characters.find(character => character.path === path)?.messages
      return STAGES.some(key => messages[key].trim() !== saved?.[key])
    })
}

export const defaults: Preset[] = [
  { name: "Quick focus", settings: { sessionMinutes: 0, preparationMinutes: 0, workMinutes: 15, shortBreakMinutes: 3, longBreakMinutes: 10, pomodorosBeforeLongBreak: 4 } },
  { name: "Classic", settings: { sessionMinutes: 0, preparationMinutes: 0, workMinutes: 25, shortBreakMinutes: 5, longBreakMinutes: 15, pomodorosBeforeLongBreak: 4 } },
  { name: "Deep work", settings: { sessionMinutes: 0, preparationMinutes: 0, workMinutes: 50, shortBreakMinutes: 10, longBreakMinutes: 30, pomodorosBeforeLongBreak: 3 } },
]
