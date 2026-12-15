import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import {
  api,
  BUILTINS,
  FullState,
  imageUrl,
  Phase,
  PHASE_LABELS,
  PHASES,
  Settings,
  Snapshot,
} from "./api";
import TitleBar from "./TitleBar";

const SETTING_FIELDS: { key: keyof Settings; label: string; min: number; max: number }[] = [
  { key: "workMinutes", label: "Focus (min)", min: 1, max: 180 },
  { key: "shortBreakMinutes", label: "Short break (min)", min: 1, max: 60 },
  { key: "longBreakMinutes", label: "Long break (min)", min: 1, max: 120 },
  { key: "pomodorosBeforeLongBreak", label: "Pomodoros before long break", min: 1, max: 12 },
];

const NEXT_LABEL: Record<Phase, string> = {
  work: "Next: break",
  shortBreak: "Next: focus",
  longBreak: "Next: focus",
};

function splitTime(secs: number): [string, string] {
  return [String(Math.floor(secs / 60)).padStart(2, "0"), String(secs % 60).padStart(2, "0")];
}

export default function App() {
  const [state, setState] = useState<FullState | null>(null);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [timerOpen, setTimerOpen] = useState(true);

  useEffect(() => {
    api.getState().then((s) => {
      setState(s);
      setDraft(s.settings);
    });
    const unlisten = listen<Snapshot>("timer:tick", (event) =>
      setState((s) => (s ? { ...s, timer: event.payload } : s)),
    );
    return () => {
      unlisten.then((stop) => stop());
    };
  }, []);

  async function run(action: () => Promise<FullState>) {
    try {
      setError(null);
      setState(await action());
    } catch (e) {
      setError(String(e));
    }
  }

  async function saveSettings() {
    if (!draft) return;
    try {
      setError(null);
      const next = await api.saveSettings(draft);
      setState(next);
      setDraft(next.settings);
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    } catch (e) {
      setError(String(e));
    }
  }

  async function chooseFile(phase: Phase) {
    const path = await open({
      multiple: false,
      directory: false,
      filters: [{ name: "Images", extensions: ["png", "jpg", "jpeg", "gif", "webp", "svg"] }],
    });
    if (typeof path === "string") {
      await run(() => api.importImage(phase, path));
    }
  }

  if (!state || !draft) {
    return (
      <div className="shell">
        <TitleBar timerOpen={timerOpen} onToggleTimer={() => setTimerOpen(!timerOpen)} />
        <main className="app loading">Loading</main>
      </div>
    );
  }

  const { timer, images } = state;
  const progress = timer.totalSecs > 0 ? 1 - timer.remainingSecs / timer.totalSecs : 0;
  const [minutes, seconds] = splitTime(timer.remainingSecs);

  return (
    <div className="shell">
      <TitleBar timerOpen={timerOpen} onToggleTimer={() => setTimerOpen(!timerOpen)} />
      <main className="app">
      {timerOpen && (
        <section className="card">
          <h2>Timer</h2>
          <div className="settings-grid">
            {SETTING_FIELDS.map((field) => (
              <label key={field.key}>
                <span>{field.label}</span>
                <input
                  type="number"
                  min={field.min}
                  max={field.max}
                  value={draft[field.key]}
                  onChange={(e) =>
                    setDraft({ ...draft, [field.key]: Number(e.target.value) || field.min })
                  }
                />
              </label>
            ))}
          </div>
          <button className="primary" onClick={saveSettings}>
            {saved ? "Saved ✓" : "Save"}
          </button>
        </section>
      )}

      <section className={`timer-card phase-${timer.phase}`}>
        <div className="timer-head">
          <div>
            <strong>{PHASE_LABELS[timer.phase]}</strong>
            <span>{timer.running ? NEXT_LABEL[timer.phase] : "Paused"}</span>
          </div>
          <div className="timer-count">
            <strong>{timer.completed}</strong>
            <span>DONE</span>
          </div>
        </div>
        <div className="time">
          <span>{minutes}</span>
          <span className="time-sep">:</span>
          <span>{seconds}</span>
          <sup>MIN</sup>
        </div>
        <div className="progress">
          <div className="progress-fill" style={{ width: `${progress * 100}%` }} />
        </div>
      </section>

      <div className="buttons">
        {timer.running ? (
          <button className="primary" onClick={() => run(api.pause)}>Pause</button>
        ) : (
          <button className="primary" onClick={() => run(api.start)}>Start</button>
        )}
        <button onClick={() => run(api.skip)}>Skip</button>
        <button onClick={() => run(api.reset)}>Reset</button>
      </div>

      <section className="card">
        <h2>Popup images</h2>
        {PHASES.map((phase) => {
          const current = images[phase];
          return (
            <div className="image-row" key={phase}>
              <div className="image-row-head">
                <img className="image-preview" src={imageUrl(current)} alt="" />
                <div>
                  <strong>{PHASE_LABELS[phase]}</strong>
                  <small>{current.kind === "custom" ? "Your image" : "Built-in"}</small>
                </div>
              </div>
              <div className="image-choices">
                {BUILTINS.map((b) => (
                  <button
                    key={b.id}
                    title={b.name}
                    className={`thumb ${current.kind === "builtin" && current.value === b.id ? "selected" : ""}`}
                    onClick={() => run(() => api.setBuiltinImage(phase, b.id))}
                  >
                    <img src={`/characters/${b.id}.svg`} alt={b.name} />
                  </button>
                ))}
                <button onClick={() => chooseFile(phase)}>Choose file</button>
                <button onClick={() => api.previewOverlay(phase)}>Preview</button>
              </div>
            </div>
          );
        })}
      </section>

      {error && <p className="error">{error}</p>}
      </main>
    </div>
  );
}
