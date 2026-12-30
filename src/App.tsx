import Configuration from "./Configuration"
import { useTimerAudio, type Preferences } from "./preferences"
import { enableAudio } from "./sounds"
import { useText } from "./language"
import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import {
  api,
  FullState,
  imageUrl,
  PHASES,
  STAGES,
  Snapshot,
} from "./api";
import TitleBar from "./TitleBar";
import TimerSettings from "./TimerSettings";

import { remember, changed, Draft, fromState, validSettings } from "./routine"
import SessionControls, { SmartProgress } from "./SessionControls"
import Timeline, { Completion } from "./Timeline"
import "./Session.css"

const labels = { preparation: "Preparation", work: "Pomodoro", shortBreak: "Short break", longBreak: "Long break" }

function splitTime(secs: number): [string, string] {
  return [String(Math.floor(secs / 60)).padStart(2, "0"), String(secs % 60).padStart(2, "0")];
}

export default function App({ prefs, save }: { prefs: Preferences, save: (p: Preferences) => void }) {
  const t = useText()
  const [state, setState] = useState<FullState | null>(null);
  const [error, setError] = useState<string | null>(null);
  useTimerAudio(state?.timer, prefs, setError)
  const [settingsOpen, showSettings] = useState(false)
  const [timerOpen, setTimerOpen] = useState(true);

  useEffect(() => {
    api.getState().then((s) => {
      setState(s);
    });
    const unlisten = listen<Snapshot>("timer:tick", (event) =>
      setState((s) => (s ? { ...s, timer: event.payload } : s)),
    );
    return () => {
      unlisten.then((stop) => stop());
    };
  }, []);

  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [planning, plan] = useState(false)
  const dirty = !!(draft && state && changed(draft, state))
  const valid = !draft || validSettings(draft.settings)
  function closeSettings() {
    if (busy) return
    setDraft(null)
    showSettings(false)
  }

  async function saveAll(next: Preferences, fullscreenBreaks: boolean) {
    setBusy(true)
    try {
      if (state && (dirty || fullscreenBreaks !== state.fullscreenBreaks)) {
        const routine = draft ?? fromState(state)
        const saved = await api.saveSettings(fullscreenBreaks, routine.settings, routine.autoStart, routine.images, routine.edits)
        setState(saved)
      }
      if (draft) remember(draft)
      save(next)
      setDraft(null)
      showSettings(false)
    } finally {
      setBusy(false)
    }
  }

  async function run(action: () => Promise<FullState>) {
    if (busy) return
    setBusy(true)
    try {
      setError(null)
      enableAudio()
      setState(await action())
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }

  if (!state) {
    return (
      <div className="shell">
        <TitleBar onSettings={() => showSettings(true)} timerOpen={timerOpen} onToggleTimer={() => setTimerOpen(!timerOpen)} />
        <main className="app loading">
          <span role="status" aria-label={t("Loading")}>
            {Array.from(t("Loading"), (letter, index) => (
              <span key={index} aria-hidden="true" style={{ animationDelay: `${index * 85}ms` }}>
                {letter}
              </span>
            ))}
          </span>
        </main>
      </div>
    );
  }

  const { timer, images } = state
  const limit = state.settings.pomodorosBeforeLongBreak
  const previous = timer.plan.slice(0, timer.index)
  const lastBreak = previous.map(segment => segment.phase).lastIndexOf("longBreak")
  const finished = previous.slice(lastBreak + 1).filter(segment => segment.phase === "work").length
  const round = Math.min(limit, Math.max(1, finished + Number(timer.plan[timer.index].phase === "work")))
  const complete = timer.status === "complete"
  const reset = () => run(api.reset)
  async function newSession() {
    await run(api.reset)
    plan(true)
  }
  const [minutes, seconds] = splitTime(timer.remainingSecs);
  const phases = timer.plan[0].phase === "preparation" ? STAGES : PHASES
  const currentImage = !complete && images[timer.phase]


  return (
    <div className="shell">
      <TitleBar onSettings={() => showSettings(true)} timerOpen={timerOpen} onToggleTimer={() => setTimerOpen(!timerOpen)} />
      {planning && <SessionControls prefs={prefs} busy={busy} running={timer.running} close={() => plan(false)}
        start={async (minutes, pace) => {
          setBusy(true)
          try {
            enableAudio()
            setState(await api.startSmart(minutes, pace))
            plan(false)
          } finally {
            setBusy(false)
          }
        }} />}
      {settingsOpen && <Configuration fullscreenBreaks={state.fullscreenBreaks} timerChanged={dirty} prefs={prefs} save={saveAll} timer={timer} close={closeSettings} busy={busy} valid={valid}>
        <TimerSettings state={state} onChange={setState} routine={draft ?? fromState(state)} edit={setDraft} busy={busy} />
      </Configuration>}
      <main className="app">
      <div className={`timer-row ${timerOpen ? "" : "solo"}`}>
        <div className="timer-col">
        <section className={`timer-card phase-${timer.phase}`}>
          {!complete && (
            <div className="phase-indicators">
              {phases.map(phase => (
                <span key={phase} aria-current={phase === timer.phase ? "step" : undefined}>
                  {t(labels[phase])}
                </span>
              ))}
            </div>
          )}
          {complete ? <strong>{t("Session complete")}</strong> : timer.pace ? <SmartProgress timer={timer} /> : (
            <div className="timer-navigation">
              <button className="smart-launch" disabled={busy} onClick={() => plan(true)}>✦ {t("Smart Session")}</button>
              {timer.phase !== "preparation" && (
                <strong className="round">{t("Round")} {round} {t("of")} {limit}</strong>
              )}
            </div>
          )}
          <div className="time" data-long={minutes.length > 2}>
            <span>{minutes}</span>
            <span className="time-sep">:</span>
            <span>{seconds}</span>
            <sup>MIN</sup>
            {currentImage && <img
              className="phase-character"
              src={imageUrl(currentImage)}
              alt=""
              title={t(labels[timer.phase])}
            />}
          </div>
          <Timeline timer={timer} />
        </section>
        <div className="buttons">
          {complete ? (
            <button className="primary" disabled={busy} onClick={reset}>{t("New session")}</button>
          ) : timer.running ? (
            <button className="primary" disabled={busy} onClick={() => run(api.pause)}>{t("Pause")}</button>
          ) : (
            <button className="primary" disabled={busy}
              onClick={() => run(api.start)}>{t(timer.status === "paused" ? "Resume" : "Start")}</button>
          )}
          {(timerOpen || timer.pace) && !complete && (
            <>
              <button disabled={busy || (timer.index === 0 && timer.cycle === 1)}
                onClick={() => run(api.previous)}>{t("Previous")}</button>
              <button disabled={busy}
                onClick={() => run(api.skip)}>{t("Skip")}</button>
              <button disabled={busy} onClick={reset}>{t(timer.pace ? "End" : "Reset")}</button>
            </>
          )}
        </div>
        </div>

      </div>

      {complete && <Completion timer={timer} reset={newSession} finish={reset} />}
      {error && <p className="error">{error}</p>}
      </main>
    </div>
  );
}
