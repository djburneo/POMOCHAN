import { useText } from "./language"
import { useEffect, useState } from "react";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import { api, BUILTINS, imageUrl, OverlayPayload, PHASE_LABELS } from "./api";

const AUTO_HIDE_MS = 10000;

export default function Overlay() {
  const t = useText()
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
  const message = payload.message ?? BUILTINS.find(b => b.id === payload.image.value)?.messages[payload.phase];

  return (
    <div className="overlay-card" key={showCount} onClick={() => api.hideOverlay()}>
      <img className="overlay-image" src={imageUrl(payload.image)} alt="" draggable={false} />
      <div className="overlay-bubble">
        <strong>{payload.message ?? t(message ?? "")}</strong>
        <span>
          {t(PHASE_LABELS[payload.phase])} · {payload.minutes} min
        </span>
      </div>
      <small className="overlay-hint">{t("click to close")}</small>
    </div>
  );
}
