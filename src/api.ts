import { convertFileSrc, invoke } from "@tauri-apps/api/core";

export type Phase = "work" | "shortBreak" | "longBreak";

export const PHASES: Phase[] = ["work", "shortBreak", "longBreak"];

export type ImageRef =
  | { kind: "builtin"; value: string }
  | { kind: "custom"; value: string };

export interface Settings {
  workMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  pomodorosBeforeLongBreak: number;
}

export interface Snapshot {
  phase: Phase;
  remainingSecs: number;
  totalSecs: number;
  running: boolean;
  completed: number;
}

export interface Images {
  work: ImageRef;
  shortBreak: ImageRef;
  longBreak: ImageRef;
}

export interface FullState {
  timer: Snapshot;
  settings: Settings;
  images: Images;
}

export interface OverlayPayload {
  phase: Phase;
  image: ImageRef;
  minutes: number;
}

export const BUILTINS = [
  { id: "tomato", name: "Tomato", category: "Food" },
  { id: "onigiri", name: "Onigiri", category: "Food" },
  { id: "sleepy-cat", name: "Sleepy cat", category: "Animals" },
];

export const PHASE_LABELS: Record<Phase, string> = {
  work: "Focus time",
  shortBreak: "Short break",
  longBreak: "Long break",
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
  skip: () => invoke<FullState>("skip_phase"),
  saveSettings: (settings: Settings) =>
    invoke<FullState>("save_settings", { settings }),
  setBuiltinImage: (phase: Phase, id: string) =>
    invoke<FullState>("set_builtin_image", { phase, id }),
  importImage: (phase: Phase, path: string) =>
    invoke<FullState>("import_image", { phase, path }),
  previewOverlay: (phase: Phase, image: ImageRef) =>
    invoke<void>("preview_overlay", { phase, image }),
  currentOverlay: () => invoke<OverlayPayload | null>("current_overlay"),
  hideOverlay: () => invoke<void>("hide_overlay"),
};
