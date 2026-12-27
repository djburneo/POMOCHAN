import { useText } from "./language"
import { getCurrentWindow } from "@tauri-apps/api/window";

const appWindow = getCurrentWindow();

type TitleBarProps = {
  onSettings: () => void;
  timerOpen: boolean;
  onToggleTimer: () => void;
};

export default function TitleBar({ onSettings, timerOpen, onToggleTimer }: TitleBarProps) {
  const t = useText()
  const viewLabel = t(timerOpen ? "Enter focus view" : "Exit focus view");
  return (
    <div className="titlebar" data-tauri-drag-region>
      <div className="titlebar-start" data-tauri-drag-region>
        <div className="titlebar-name" data-tauri-drag-region>
          <img src="/characters/tomato.svg" alt="" data-tauri-drag-region />
          <span data-tauri-drag-region>Pomochan</span>
        </div>
        <button
          aria-label={viewLabel}
          aria-expanded={timerOpen}
          title={viewLabel}
          className={`nav-toggle ${!timerOpen ? "active" : ""}`}
          onClick={onToggleTimer}
        >
          <svg viewBox="0 0 10 10" aria-hidden="true">
            <path d={timerOpen
              ? "M1 3.5V1h2.5 M6.5 1H9v2.5 M9 6.5V9H6.5 M3.5 9H1V6.5"
              : "M1 3.5h2.5V1 M6.5 1v2.5H9 M9 6.5H6.5V9 M3.5 9V6.5H1"}
            />
          </svg>
        </button>
      </div>
      <button className="nav-toggle settings-gear" aria-haspopup="dialog" aria-label={t("Settings")} title={t("Settings")} onClick={onSettings}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M10 2h4l.6 2.6 2 .9 2.4-1.4 2.9 3-1.4 2.3.8 2 2.2.6v3.6l-2.6.6-.8 2 1.3 2.3-2.8 2.8-2.4-1.4-2 .8-.6 2.6h-4l-.6-2.6-2-.8-2.4 1.4-2.8-2.8 1.3-2.3-.8-2L0 15.6V12l2.6-.6.8-2L2 7.1l2.9-3 2.4 1.4 2-.9Z" transform="translate(1 -0.5) scale(.92)" />
          <circle cx="12" cy="12" r="3.6" />
        </svg>
      </button>
      <div className="titlebar-controls">
        <button aria-label={t("Minimize")} onClick={() => appWindow.minimize()}>
          <svg viewBox="0 0 10 10"><path d="M1 5h8" /></svg>
        </button>
        <button aria-label={t("Maximize")} onClick={() => appWindow.toggleMaximize()}>
          <svg viewBox="0 0 10 10"><rect x="1.5" y="1.5" width="7" height="7" /></svg>
        </button>
        <button aria-label={t("Close")} className="close" onClick={() => appWindow.close()}>
          <svg viewBox="0 0 10 10"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7" /></svg>
        </button>
      </div>
    </div>
  );
}
