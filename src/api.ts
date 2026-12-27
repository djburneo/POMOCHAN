import { convertFileSrc, invoke } from "@tauri-apps/api/core";

export type Phase = "work" | "shortBreak" | "longBreak";

export const PHASES: Phase[] = ["work", "shortBreak", "longBreak"];

export type ImageRef =
  | { kind: "builtin"; value: string }
  | { kind: "custom"; value: string };

export interface Settings {
  sessionMinutes: number;
  preparationMinutes: number;
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  pomodorosBeforeLongBreak: number;
}

export interface Preset {
  name: string;
  settings: Settings;
  images?: Images | null;
  autoStart?: AutoStart | null;
}

export type Stage = Phase | "preparation";
export const STAGES: Stage[] = ["preparation", ...PHASES]
export interface Segment {
  phase: Stage;
  seconds: number;
  skipped: boolean;
  spent: number;
}

export type Pace = "Gentle" | "Balanced" | "Intensive"

export interface Snapshot {
  pace: Pace | null
  phase: Stage;
  status: "idle" | "running" | "paused" | "ready" | "complete";
  plan: Segment[];
  index: number;
  unlimited: boolean;
  cycle: number;
  remainingSecs: number;
  totalSecs: number;
  running: boolean;
  waiting: boolean;
  completed: number;
}

export type Images = Record<Stage, ImageRef | null>;

export function sameImage(a: ImageRef | null, b: ImageRef | null) {
  return a?.kind === b?.kind && a?.value === b?.value;
}

export type Messages = Record<Stage, string>;

export interface Character {
  name: string;
  path: string;
  messages: Messages;
}

export interface AutoStart {
  pomodoros: boolean;
  breaks: boolean;
}

export interface FullState {
  fullscreenBreaks: boolean
  autoStart: AutoStart;
  characters: Character[];
  timer: Snapshot;
  started: boolean;
  presets: Preset[];
  settings: Settings;
  images: Images;
}

export interface OverlayPayload {
  message: string | null;
  phase: Stage;
  image: ImageRef;
  minutes: number;
}

export const BUILTINS = [
  { id: "tomato", name: "Tomato", category: "Food", messages: {
    preparation: "Get ready to focus!",
    work: "Let's crush those tasks!",
    shortBreak: "Time to freshen up!",
    longBreak: "You're doing amazing! Enjoy your break!",
  } },
  { id: "onigiri", name: "Onigiri", category: "Food", messages: {
    preparation: "Gather what you need!",
    work: "One grain at a time!",
    shortBreak: "Take a little snack break!",
    longBreak: "Time to recharge your energy!",
  } },
  { id: "sleepy-cat", name: "Sleepy cat", category: "Animals", messages: {
    preparation: "Stretch and get ready!",
    work: "No more naps. Let's focus!",
    shortBreak: "Stretch those paws!",
    longBreak: "Finally, nap time!",
  } },
];

export const PHASE_LABELS: Record<Stage, string> = {
  preparation: "Preparation",
  work: "Pomodoro duration",
  shortBreak: "Short break duration",
  longBreak: "Long break duration",
};

export function imageUrl(image: ImageRef): string {
  return image.kind === "builtin"
    ? `/characters/${image.value}.svg`
    : convertFileSrc(image.value);
}

export const api = {
  plan: (minutes: number, pace: Pace) => invoke<Snapshot>("smart_plan", { minutes, pace }),
  startSmart: (minutes: number, pace: Pace) => invoke<FullState>("start_smart", { minutes, pace }),
  getState: () => invoke<FullState>("get_state"),
  start: () => invoke<FullState>("start_timer"),
  pause: () => invoke<FullState>("pause_timer"),
  reset: () => invoke<FullState>("reset_timer"),
  selectPhase: (phase: Stage) => invoke<FullState>("select_phase", { phase }),
  skip: () => invoke<FullState>("skip_phase"),
  savePresets: (presets: Preset[]) => invoke<FullState>("save_presets", { presets }),
  saveSettings: (fullscreenBreaks: boolean, settings: Settings, autoStart: AutoStart, images: Images, edits: Record<string, Messages>) =>
    invoke<FullState>("save_settings", { fullscreenBreaks, settings, autoStart, images, edits }),
  deleteCharacter: (path: string) => invoke<FullState>("delete_character", { path }),
  importImage: (path: string) =>
    invoke<FullState>("import_image", { path }),
  previewOverlay: (phase: Stage, image: ImageRef, message: string) =>
    invoke<void>("preview_overlay", { phase, image, message }),
  currentOverlay: () => invoke<OverlayPayload | null>("current_overlay"),
  hideOverlay: () => invoke<void>("hide_overlay"),
};
