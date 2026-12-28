import { useText } from "./language"
import { useEffect, useState } from "react";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { api, BUILTINS, imageUrl, OverlayPayload } from "./api";

const phases = { preparation: "Preparation", work: "Pomodoro", shortBreak: "Short break", longBreak: "Long break" }

const AUTO_HIDE_MS = 10000;

export default function Overlay() {
  const t = useText()
  const [payload, setPayload] = useState<OverlayPayload | null>(null);
  const [showCount, setShowCount] = useState(0);
  const hide = () => {
    setPayload(null)
    void api.hideOverlay()
  }

  useEffect(() => {
    api.currentOverlay().then((p) => {
      if (!p) return;
      setPayload(p);
      setShowCount((n) => n + 1);
    });
    const unlisten = getCurrentWebviewWindow().listen<OverlayPayload>(
      "overlay:show",
      (event) => {
        setPayload(event.payload);
        setShowCount((n) => n + 1);
      },
    );
    return () => {
      unlisten.then((stop) => stop());
    };
  }, []);

  useEffect(() => {
    if (showCount === 0) return;
    const timeout = setTimeout(hide, AUTO_HIDE_MS);
    return () => clearTimeout(timeout);
  }, [showCount]);

  if (!payload) return null;
  const message = payload.message ?? BUILTINS.find(b => b.id === payload.image.value)?.messages[payload.phase];

  return (
    <div className="overlay-card" key={showCount} onClick={hide}>
      <img className="overlay-image" src={imageUrl(payload.image)} alt="" draggable={false} />
      <div className="overlay-bubble">
        <p>{payload.message ?? t(message ?? "")}</p>
        <div className="overlay-meta">
          <span>{t(phases[payload.phase])}</span>
          <span>{payload.minutes} min</span>
        </div>
        <button className="overlay-close" aria-label={t("click to close")}>
          <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M3 3l10 10M13 3L3 13" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}
