import { useEffect, useState } from "react";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { api, imageUrl, OverlayPayload, PHASE_LABELS } from "./api";

const AUTO_HIDE_MS = 10000;

const MESSAGES = {
  work: "Let's focus!",
  shortBreak: "Time to rest a little!",
  longBreak: "Great job! Take a long break!",
};

export default function Overlay() {
  const [payload, setPayload] = useState<OverlayPayload | null>(null);
  const [showCount, setShowCount] = useState(0);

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
    const timeout = setTimeout(() => api.hideOverlay(), AUTO_HIDE_MS);
    return () => clearTimeout(timeout);
  }, [showCount]);

  if (!payload) return null;

  return (
    <div className="overlay-card" key={showCount} onClick={() => api.hideOverlay()}>
      <img className="overlay-image" src={imageUrl(payload.image)} alt="" draggable={false} />
      <div className="overlay-bubble">
        <strong>{MESSAGES[payload.phase]}</strong>
        <span>
          {PHASE_LABELS[payload.phase]} · {payload.minutes} min
        </span>
      </div>
      <small className="overlay-hint">click to close</small>
    </div>
  );
}
