import { getCurrentWindow } from "@tauri-apps/api/window";

const appWindow = getCurrentWindow();

type TitleBarProps = {
  timerOpen: boolean;
  onToggleTimer: () => void;
};

export default function TitleBar({ timerOpen, onToggleTimer }: TitleBarProps) {
  return (
    <div className="titlebar" data-tauri-drag-region>
      <div className="titlebar-start" data-tauri-drag-region>
        <div className="titlebar-name" data-tauri-drag-region>
          <img src="/characters/tomato.svg" alt="" data-tauri-drag-region />
          <span data-tauri-drag-region>Pomochan</span>
        </div>
        <button
          aria-label="Timer settings"
          aria-expanded={timerOpen}
          title="Timer settings"
          className={`nav-toggle ${timerOpen ? "active" : ""}`}
          onClick={onToggleTimer}
        >
          <svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" /><path d="M5 2.8V5l1.5 1" /></svg>
        </button>
      </div>
      <div className="titlebar-controls">
        <button aria-label="Minimize" onClick={() => appWindow.minimize()}>
          <svg viewBox="0 0 10 10"><path d="M1 5h8" /></svg>
        </button>
        <button aria-label="Maximize" onClick={() => appWindow.toggleMaximize()}>
          <svg viewBox="0 0 10 10"><rect x="1.5" y="1.5" width="7" height="7" /></svg>
        </button>
        <button aria-label="Close" className="close" onClick={() => appWindow.close()}>
          <svg viewBox="0 0 10 10"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" /></svg>
        </button>
      </div>
    </div>
  );
}
