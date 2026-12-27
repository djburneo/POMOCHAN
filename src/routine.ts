import { FullState, Messages, PHASES, sameImage, Settings } from "./api"
import { fields, matches, valid } from "./TimerControl"

export type Draft = Pick<FullState, "settings" | "images" | "autoStart"> & { edits: Record<string, Messages> }

export function fromState({ settings, images, autoStart }: FullState): Draft {
  return { settings, images, autoStart, edits: {} }
}

export function validSettings(s: Settings) {
  return fields.every(({ key, min, max }) => valid(s[key], min, max)) &&
    valid(s.sessionMinutes, 0, 1440) && valid(s.preparationMinutes, 0, 15)
}

export function changed(d: Draft, s: FullState) {
  return !matches(d.settings, s.settings) ||
    d.settings.sessionMinutes !== s.settings.sessionMinutes ||
    d.settings.preparationMinutes !== s.settings.preparationMinutes ||
    PHASES.some(key => !sameImage(d.images[key], s.images[key])) ||
    d.autoStart.pomodoros !== s.autoStart.pomodoros || d.autoStart.breaks !== s.autoStart.breaks ||
    Object.keys(d.edits).length > 0
}
