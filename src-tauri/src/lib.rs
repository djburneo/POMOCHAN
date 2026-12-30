mod breaks;
mod config;
mod timer;

use config::{Character, Config, ImageRef, Images, Messages, Preset};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use timer::{Pace, AutoStart, Phase, Settings, Snapshot, Status, Timer};

const OVERLAY: &str = "overlay";
const ALLOWED_EXTENSIONS: [&str; 6] = ["png", "jpg", "jpeg", "gif", "webp", "svg"];

struct AppState {
    protection: Option<(Instant, u64)>,
    config: Config,
    timer: Timer,
    regular: Option<Timer>,
    config_path: PathBuf,
    images_dir: PathBuf,
    overlay: Option<OverlayPayload>,
}

type Shared = Mutex<AppState>;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct OverlayPayload {
    phase: Phase,
    image: ImageRef,
    minutes: u32,
    message: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FullState {
    fullscreen_breaks: bool,
    auto_start: AutoStart,
    timer: Snapshot,
    settings: Settings,
    images: Images,
    characters: Vec<Character>,
    presets: Vec<Preset>,
    started: bool,
}

fn lock(state: &Shared) -> MutexGuard<'_, AppState> {
    state
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

impl AppState {
    fn begin_smart(&mut self, timer: Timer, now: Instant) -> Result<(), String> {
        if self.regular.is_some() {
            return Err("Smart Session is already active".into());
        }
        self.timer.pause(now);
        self.regular = Some(std::mem::replace(&mut self.timer, timer));
        self.timer.start(now);
        Ok(())
    }

    fn reset(&mut self) {
        if let Some(regular) = self.regular.take() {
            self.timer = regular;
            self.overlay = None;
        } else {
            self.timer.reset(&self.config.settings);
        }
    }

    fn full(&self) -> FullState {
        FullState {
            fullscreen_breaks: self.config.fullscreen_breaks,
            auto_start: self.config.auto_start,
            timer: self.timer.snapshot(Instant::now()),
            settings: self.config.settings.clone(),
            images: self.config.images.clone(),
            characters: self.config.characters.clone(),
            presets: self.config.presets.clone(),
            started: self.timer.has_started(),
        }
    }

    fn payload_for(&mut self, phase: Phase) -> Option<OverlayPayload> {
        if !self.timer.is_running()
            || (self.config.fullscreen_breaks && matches!(phase, Phase::ShortBreak | Phase::LongBreak))
        {
            self.overlay = None;
            return None;
        }
        let Some(image) = self.config.images.get(phase).clone() else {
            self.overlay = None;
            return None;
        };
        let mut payload = self.payload_with(phase, image, None);
        payload.minutes = self.timer.total_minutes();
        self.overlay = Some(payload.clone());
        Some(payload)
    }

    fn payload_with(
        &mut self,
        phase: Phase,
        image: ImageRef,
        preview: Option<String>,
    ) -> OverlayPayload {
        let message = preview.or_else(|| match &image {
            ImageRef::Custom(path) => self
                .config
                .character(path)
                .map(|c| c.messages.get(phase).to_owned()),
            ImageRef::Builtin(_) => None,
        });
        let payload = OverlayPayload {
            phase,
            image,
            message,
            minutes: self.config.settings.minutes(phase),
        };
        self.overlay = Some(payload.clone());
        payload
    }

    fn commit_config(&mut self, config: Config) -> Result<FullState, String> {
        config::save(&self.config_path, &config)?;
        self.config = config;
        Ok(self.full())
    }
}

fn show_overlay(app: &AppHandle, payload: OverlayPayload) {
    let Some(window) = app.get_webview_window(OVERLAY) else {
        return;
    };
    let _ = app.emit_to(OVERLAY, "overlay:show", payload);
    let _ = window.center();
    let _ = window.show();
    let _ = window.set_always_on_top(true);
}

fn broadcast(app: &AppHandle, snapshot: Snapshot) {
    let _ = app.emit("timer:tick", snapshot);
}

fn notify_timer(app: &AppHandle, kind: &str, snapshot: &Snapshot) {
    let _ = app.emit_to("main", "timer:notice", (kind, snapshot));
}

#[tauri::command]
fn show_notice(app: AppHandle, notice: serde_json::Value) -> Result<(), String> {
    let window = app.get_webview_window("notice").ok_or("Notification window unavailable")?;
    if let Some(monitor) = window.primary_monitor().map_err(|e| e.to_string())? {
        let area = monitor.work_area();
        let size = window.outer_size().map_err(|e| e.to_string())?;
        let margin = (16.0 * monitor.scale_factor()) as i32;
        let position = tauri::PhysicalPosition::new(
            area.position.x + area.size.width as i32 - size.width as i32 - margin,
            area.position.y + area.size.height as i32 - size.height as i32 - margin,
        );
        window.set_position(position).map_err(|e| e.to_string())?;
    }
    app.emit_to("notice", "notice:show", notice).map_err(|e| e.to_string())?;
    window.show().map_err(|e| e.to_string())
}

#[tauri::command]
fn hide_notice(app: AppHandle) {
    if let Some(window) = app.get_webview_window("notice") {
        let _ = window.hide();
    }
}

fn spawn_ticker(app: AppHandle) {
    thread::spawn(move || {
        let mut previous = 0;
        let mut last_update = Instant::now();
        loop {
            thread::sleep(Duration::from_millis(250));
            let state = app.state::<Shared>();
            let (snapshot, payload, ended) = {
                let mut guard = lock(&state);
                let s = &mut *guard;
                let now = Instant::now();
                let transition = s
                    .timer
                    .tick(&s.config.settings, s.config.auto_start, now);
                let remaining = s.timer.remaining(now).as_millis().div_ceil(1000) as u64;
                if transition.is_none() && remaining == previous && last_update.elapsed() < Duration::from_secs(15) {
                    continue;
                }
                last_update = now;
                let payload = transition.and_then(|phase| s.payload_for(phase));
                (s.timer.snapshot(now), payload, transition.is_some())
            };
            if let Some(payload) = payload {
                show_overlay(&app, payload);
            }
            if ended {
                notify_timer(&app, "end", &snapshot);
            } else if snapshot.running && previous > 60 && snapshot.remaining_secs <= 60 && snapshot.total_secs > 60 {
                notify_timer(&app, "minute", &snapshot);
            }
            previous = snapshot.remaining_secs;
            broadcast(&app, snapshot);
        }
    });
}

#[tauri::command]
fn get_state(state: State<'_, Shared>) -> FullState {
    lock(&state).full()
}

#[tauri::command]
fn smart_plan(minutes: u32, pace: Pace) -> Result<Snapshot, String> {
    Ok(Timer::smart(minutes, pace)?.snapshot(Instant::now()))
}

#[tauri::command]
fn start_smart(app: AppHandle, state: State<'_, Shared>, minutes: u32, pace: Pace) -> Result<FullState, String> {
    let timer = Timer::smart(minutes, pace)?;
    let (full, payload) = {
        let mut s = lock(&state);
        s.begin_smart(timer, Instant::now())?;
        let payload = s.payload_for(Phase::Work);
        (s.full(), payload)
    };
    if let Some(payload) = payload {
        show_overlay(&app, payload);
    }
    Ok(full)
}

#[tauri::command]
fn start_timer(app: AppHandle, state: State<'_, Shared>) -> FullState {
    let (full, payload) = {
        let mut s = lock(&state);
        let fresh = s.timer.start(Instant::now());
        let phase = s.timer.phase();
        let payload = if fresh { s.payload_for(phase) } else { None };
        (s.full(), payload)
    };
    if let Some(payload) = payload {
        show_overlay(&app, payload);
    }
    full
}

#[tauri::command]
fn pause_timer(state: State<'_, Shared>) -> FullState {
    let mut s = lock(&state);
    s.timer.pause(Instant::now());
    s.full()
}

#[tauri::command]
fn reset_timer(app: AppHandle, state: State<'_, Shared>) -> FullState {
    let (full, ended_smart) = {
        let mut s = lock(&state);
        let ended_smart = s.regular.is_some();
        s.reset();
        (s.full(), ended_smart)
    };
    if ended_smart {
        hide_overlay(app);
    }
    full
}

#[tauri::command]
fn previous_phase(app: AppHandle, state: State<'_, Shared>) -> FullState {
    let full = {
        let mut s = lock(&state);
        if !s.timer.previous() {
            return s.full();
        }
        s.overlay = None;
        s.full()
    };
    broadcast(&app, full.timer.clone());
    hide_overlay(app);
    full
}

#[tauri::command]
fn skip_phase(app: AppHandle, state: State<'_, Shared>) -> FullState {
    advance_phase(app, state, None)
}

fn advance_phase(app: AppHandle, state: State<'_, Shared>, source: Option<&str>) -> FullState {
    let (full, payload) = {
        let mut guard = lock(&state);
        let s = &mut *guard;
        if source.is_some_and(|label| !breaks::current(s, label)) {
            return s.full();
        }
        let phase = if source.is_some() {
            s.timer.end_break(&s.config.settings, s.config.auto_start, Instant::now())
        } else {
            s.timer.skip(&s.config.settings, s.config.auto_start, Instant::now())
        };
        let payload = s.payload_for(phase);
        (s.full(), payload)
    };
    broadcast(&app, full.timer.clone());
    if let Some(payload) = payload {
        show_overlay(&app, payload);
    } else {
        hide_overlay(app);
    }
    full
}

#[tauri::command]
fn save_presets(mut presets: Vec<Preset>, state: State<'_, Shared>) -> Result<FullState, String> {
    let mut s = lock(&state);
    let mut names = std::collections::HashSet::new();
    for preset in &mut presets {
        preset.name = preset.name.trim().to_owned();
        if preset.name.is_empty() || !names.insert(preset.name.to_lowercase()) {
            return Err("Choose a unique preset name".into());
        }
        preset.settings.session_minutes = 0;
        preset.settings = preset.settings.clone().clamped();
    }
    let mut config = s.config.clone();
    config.presets = presets;
    config::save(&s.config_path, &config)?;
    s.config = config;
    Ok(s.full())
}

#[tauri::command]
fn save_settings(
    fullscreen_breaks: bool,
    settings: Settings,
    auto_start: AutoStart,
    images: Images,
    edits: std::collections::HashMap<String, Messages>,
    state: State<'_, Shared>,
) -> Result<FullState, String> {
    let mut guard = lock(&state);
    let s = &mut *guard;
    let mut config = s.config.clone();
    config.settings = Settings { session_minutes: 0, ..settings }.clamped();
    config.fullscreen_breaks = fullscreen_breaks;
    config.auto_start = auto_start;
    config.images = images;
    for (path, mut messages) in edits {
        messages.validate()?;
        config.characters.iter_mut().find(|c| c.path == path)
            .ok_or("Character not found")?.messages = messages;
    }
    config::save(&s.config_path, &config)?;
    s.regular.as_mut().unwrap_or(&mut s.timer).apply_settings(&s.config.settings, &config.settings);
    s.config = config;
    Ok(s.full())
}

#[tauri::command]
fn delete_character(path: String, state: State<'_, Shared>) -> Result<FullState, String> {
    let mut s = lock(&state);
    let mut config = s.config.clone();
    config.delete_character(&path)?;
    let full = s.commit_config(config)?;
    if Path::new(&path).parent() == Some(s.images_dir.as_path()) {
        if let Err(error) = fs::remove_file(path) {
            if error.kind() != std::io::ErrorKind::NotFound {
                eprintln!("Could not remove character file: {error}");
            }
        }
    }
    Ok(full)
}

#[tauri::command]
fn import_image(path: String, state: State<'_, Shared>) -> Result<FullState, String> {
    let source = PathBuf::from(&path);
    let ext = source
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_lowercase)
        .filter(|e| ALLOWED_EXTENSIONS.contains(&e.as_str()))
        .ok_or("Only PNG, JPG, GIF, WEBP or SVG images are allowed")?;
    let mut s = lock(&state);
    fs::create_dir_all(&s.images_dir).map_err(|e| e.to_string())?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or_default();
    let target = s
        .images_dir
        .join(format!("character-{stamp}.{ext}"));
    fs::copy(&source, &target).map_err(|e| format!("Could not copy the image: {e}"))?;
    let path = target.to_string_lossy().into_owned();
    let mut config = s.config.clone();
    config
        .characters
        .push(Character::new(path, &source));
    s.commit_config(config).inspect_err(|_| {
        let _ = fs::remove_file(target);
    })
}

#[tauri::command]
fn preview_overlay(
    phase: Phase,
    image: ImageRef,
    message: Option<String>,
    app: AppHandle,
    state: State<'_, Shared>,
) {
    let payload = lock(&state).payload_with(phase, image, message);
    show_overlay(&app, payload);
}

#[tauri::command]
fn current_overlay(state: State<'_, Shared>) -> Option<OverlayPayload> {
    lock(&state).overlay.clone()
}

#[tauri::command]
fn hide_overlay(app: AppHandle) {
    if let Some(window) = app.get_webview_window(OVERLAY) {
        let _ = window.hide();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let config_path = app.path().app_config_dir()?.join("config.json");
            let images_dir = app.path().app_data_dir()?.join("images");
            let config = config::load(&config_path);
            let timer = Timer::new(&config.settings);
            app.manage::<Shared>(Mutex::new(AppState {
                config,
                timer,
                protection: None,
                regular: None,
                config_path,
                images_dir,
                overlay: None,
            }));
            spawn_ticker(app.handle().clone());
            breaks::watch(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, WindowEvent::CloseRequested { .. }) {
                window.app_handle().exit(0);
            }
        })
        .invoke_handler(tauri::generate_handler![
            breaks::break_ready,
            breaks::end_break,
            get_state,
            show_notice,
            hide_notice,
            smart_plan,
            start_smart,
            start_timer,
            pause_timer,
            reset_timer,
            previous_phase,
            skip_phase,
            save_settings,
            save_presets,
            delete_character,
            import_image,
            preview_overlay,
            current_overlay,
            hide_overlay
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod assignment_tests {
    use super::*;

    #[test]
    fn smart_session_restores_regular_progress_and_settings() {
        let mut config = Config::default();
        config.settings.preparation_minutes = 5;
        let mut state = AppState {
            protection: None,
            regular: None,
            timer: Timer::new(&config.settings),
            config: config.clone(),
            config_path: PathBuf::new(),
            images_dir: PathBuf::new(),
            overlay: None,
        };
        let now = Instant::now();
        state.timer.start(now);
        let later = now + std::time::Duration::from_secs(45);
        state.begin_smart(Timer::smart(240, Pace::Gentle).unwrap(), later).unwrap();
        assert!(state.timer.is_running());
        assert_eq!(state.timer.phase(), Phase::Work);
        assert!(state.begin_smart(Timer::smart(60, Pace::Intensive).unwrap(), later).is_err());
        state.timer.skip(&config.settings, config.auto_start, later);
        state.reset();
        assert_eq!(state.config, config);
        assert_eq!(state.timer.phase(), Phase::Preparation);
        assert_eq!(state.timer.status(), Status::Paused);
        assert_eq!(state.timer.remaining(later).as_secs(), 255);
    }

    #[test]
    fn protection_only_applies_to_running_breaks_and_rejects_stale_exits() {
        let config = Config::default();
        let mut state = AppState {
            protection: None,
            regular: None,
            timer: Timer::new(&config.settings),
            config,
            config_path: PathBuf::new(),
            images_dir: PathBuf::new(),
            overlay: None,
        };
        let now = Instant::now();
        let settings = state.config.settings.clone();
        let auto = state.config.auto_start;
        state.timer.start(now);
        assert!(state.timer.break_deadline().is_none());
        for phase in [Phase::ShortBreak, Phase::LongBreak] {
            while state.timer.phase() != phase {
                state.timer.skip(&settings, timer::AutoStart { pomodoros: false, breaks: false }, now);
            }
            assert!(state.timer.break_deadline().is_none());
            state.timer.start(now);
            state.protection = Some((state.timer.break_deadline().unwrap(), 2));
            assert!(!breaks::current(&state, "break-2-0"));
            state.config.fullscreen_breaks = true;
            assert!(state.payload_for(phase).is_none());
            assert!(breaks::current(&state, "break-2-0"));
            assert!(breaks::current(&state, "break-2-1"));
            assert!(!breaks::current(&state, "break-1-0"));
            state.timer.pause(now);
            assert!(!breaks::current(&state, "break-2-0"));
            state.timer.start(now);
            assert_eq!(state.timer.end_break(&settings, auto, now), Phase::Work);
            assert_eq!(state.timer.status(), Status::Ready);
            assert!(!breaks::current(&state, "break-2-1"));
            state.config.fullscreen_breaks = false;
        }
        state.config.fullscreen_breaks = true;
        state.begin_smart(Timer::smart(120, Pace::Balanced).unwrap(), now).unwrap();
        state.timer.skip(&settings, auto, now);
        state.protection = Some((state.timer.break_deadline().unwrap(), 3));
        assert!(breaks::current(&state, "break-3-0"));
        assert_eq!(state.timer.end_break(&settings, auto, now), Phase::Work);
        assert_eq!(state.timer.status(), Status::Ready);
        assert!(!breaks::current(&state, "break-3-0"));
    }

    #[test]
    fn unassigned_break_still_runs_without_popup() {
        let mut config = Config::default();
        config.images.short_break = None;
        let mut state = AppState {
            protection: None,
            regular: None,
            timer: Timer::new(&config.settings),
            config,
            config_path: PathBuf::new(),
            images_dir: PathBuf::new(),
            overlay: None,
        };
        assert!(state.payload_for(Phase::Work).is_none());
        state.timer.start(Instant::now());
        assert!(state.payload_for(Phase::Work).is_some());
        let phase = state.timer.skip(&state.config.settings, state.config.auto_start, Instant::now());
        assert_eq!(phase, Phase::ShortBreak);
        assert!(state.timer.is_running());
        assert!(state.payload_for(phase).is_none());
        assert!(state.overlay.is_none());
        let phase = state.timer.skip(&state.config.settings, state.config.auto_start, Instant::now());
        assert_eq!(phase, Phase::Work);
        assert_eq!(state.timer.status(), Status::Ready);
        assert!(state.payload_for(phase).is_none());
        assert!(state.timer.start(Instant::now()));
        assert!(state.payload_for(phase).is_some());
    }
}
