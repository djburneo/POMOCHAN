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
export interface Segment {
  phase: Stage;
  seconds: number;
  skipped: boolean;
  spent: number;
}

export interface Snapshot {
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

export type Images = Record<Phase, ImageRef | null>;

export function sameImage(a: ImageRef | null, b: ImageRef | null) {
  return a?.kind === b?.kind && a?.value === b?.value;
}

export type Messages = Record<Phase, string>;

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
  phase: Phase;
  image: ImageRef;
  minutes: number;
}

export const BUILTINS = [
  { id: "tomato", name: "Tomato", category: "Food", messages: {
    work: "Let's crush those tasks!",
    shortBreak: "Time to freshen up!",
    longBreak: "You're doing amazing! Enjoy your break!",
  } },
  { id: "onigiri", name: "Onigiri", category: "Food", messages: {
    work: "One grain at a time!",
    shortBreak: "Take a little snack break!",
    longBreak: "Time to recharge your energy!",
  } },
  { id: "sleepy-cat", name: "Sleepy cat", category: "Animals", messages: {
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
  getState: () => invoke<FullState>("get_state"),
  start: () => invoke<FullState>("start_timer"),
  pause: () => invoke<FullState>("pause_timer"),
  reset: () => invoke<FullState>("reset_timer"),
  selectPhase: (phase: Phase) => invoke<FullState>("select_phase", { phase }),
  skip: () => invoke<FullState>("skip_phase"),
  savePresets: (presets: Preset[]) => invoke<FullState>("save_presets", { presets }),
  previewPlan: (settings: Settings) => invoke<Snapshot>("preview_plan", { settings }),
  saveSettings: (settings: Settings, autoStart: AutoStart, images: Images, edits: Record<string, Messages>) =>
    invoke<FullState>("save_settings", { settings, autoStart, images, edits }),
  deleteCharacter: (path: string) => invoke<FullState>("delete_character", { path }),
  importImage: (path: string) =>
    invoke<FullState>("import_image", { path }),
  previewOverlay: (phase: Phase, image: ImageRef, message: string) =>
    invoke<void>("preview_overlay", { phase, image, message }),
  currentOverlay: () => invoke<OverlayPayload | null>("current_overlay"),
  hideOverlay: () => invoke<void>("hide_overlay"),
};
