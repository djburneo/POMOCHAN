mod config;
mod timer;

use config::{Config, ImageRef, Images};
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use timer::{Phase, Settings, Snapshot, Timer};

const OVERLAY: &str = "overlay";
const ALLOWED_EXTENSIONS: [&str; 6] = ["png", "jpg", "jpeg", "gif", "webp", "svg"];

struct AppState {
    config: Config,
    timer: Timer,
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
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct FullState {
    timer: Snapshot,
    settings: Settings,
    images: Images,
}

fn lock(state: &Shared) -> MutexGuard<'_, AppState> {
    state
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner())
}

impl AppState {
    fn full(&self) -> FullState {
        FullState {
            timer: self.timer.snapshot(Instant::now()),
            settings: self.config.settings.clone(),
            images: self.config.images.clone(),
        }
    }

    fn payload_for(&mut self, phase: Phase) -> OverlayPayload {
        let image = self.config.images.get(phase).clone();
        self.payload_with(phase, image)
    }

    fn payload_with(&mut self, phase: Phase, image: ImageRef) -> OverlayPayload {
        let payload = OverlayPayload {
            phase,
            image,
            minutes: self.config.settings.minutes(phase),
        };
        self.overlay = Some(payload.clone());
        payload
    }

    fn persist(&self) -> Result<(), String> {
        config::save(&self.config_path, &self.config)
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

fn spawn_ticker(app: AppHandle) {
    thread::spawn(move || {
        loop {
            thread::sleep(Duration::from_millis(250));
            let state = app.state::<Shared>();
            let (snapshot, payload) = {
                let mut guard = lock(&state);
                let s = &mut *guard;
                let now = Instant::now();
                let payload = s
                    .timer
                    .tick(&s.config.settings, now)
                    .map(|phase| s.payload_for(phase));
                (s.timer.snapshot(now), payload)
            };
            if let Some(payload) = payload {
                show_overlay(&app, payload);
            }
            broadcast(&app, snapshot);
        }
    });
}

#[tauri::command]
fn get_state(state: State<'_, Shared>) -> FullState {
    lock(&state).full()
}

#[tauri::command]
fn start_timer(app: AppHandle, state: State<'_, Shared>) -> FullState {
    let (full, payload) = {
        let mut s = lock(&state);
        let fresh = s.timer.start(Instant::now());
        let phase = s.timer.phase();
        let payload = fresh.then(|| s.payload_for(phase));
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
fn reset_timer(state: State<'_, Shared>) -> FullState {
    let mut guard = lock(&state);
    let s = &mut *guard;
    s.timer.reset(&s.config.settings);
    s.full()
}

#[tauri::command]
fn skip_phase(app: AppHandle, state: State<'_, Shared>) -> FullState {
    let (full, payload) = {
        let mut guard = lock(&state);
        let s = &mut *guard;
        let phase = s.timer.advance(&s.config.settings, Instant::now());
        let payload = s.payload_for(phase);
        (s.full(), payload)
    };
    show_overlay(&app, payload);
    full
}

#[tauri::command]
fn save_settings(settings: Settings, state: State<'_, Shared>) -> Result<FullState, String> {
    let mut guard = lock(&state);
    let s = &mut *guard;
    s.config.settings = settings.clamped();
    if !s.timer.has_started() {
        s.timer.reset(&s.config.settings);
    }
    s.persist()?;
    Ok(s.full())
}

#[tauri::command]
fn set_builtin_image(
    phase: Phase,
    id: String,
    state: State<'_, Shared>,
) -> Result<FullState, String> {
    let mut s = lock(&state);
    let old = s.config.images.set(phase, ImageRef::Builtin(id));
    remove_custom(&s.images_dir, old);
    s.persist()?;
    Ok(s.full())
}

#[tauri::command]
fn import_image(phase: Phase, path: String, state: State<'_, Shared>) -> Result<FullState, String> {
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
        .map(|d| d.as_millis())
        .unwrap_or_default();
    let target = s
        .images_dir
        .join(format!("{}-{stamp}.{ext}", phase_slug(phase)));
    fs::copy(&source, &target).map_err(|e| format!("Could not copy the image: {e}"))?;
    let old = s.config.images.set(
        phase,
        ImageRef::Custom(target.to_string_lossy().into_owned()),
    );
    remove_custom(&s.images_dir, old);
    s.persist()?;
    Ok(s.full())
}

#[tauri::command]
fn preview_overlay(phase: Phase, image: ImageRef, app: AppHandle, state: State<'_, Shared>) {
    let payload = lock(&state).payload_with(phase, image);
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

fn phase_slug(phase: Phase) -> &'static str {
    match phase {
        Phase::Work => "work",
        Phase::ShortBreak => "short-break",
        Phase::LongBreak => "long-break",
    }
}

fn remove_custom(images_dir: &Path, old: ImageRef) {
    if let ImageRef::Custom(old_path) = old {
        let old_path = PathBuf::from(old_path);
        if old_path.starts_with(images_dir) {
            let _ = fs::remove_file(old_path);
        }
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
                config_path,
                images_dir,
                overlay: None,
            }));
            spawn_ticker(app.handle().clone());
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" && matches!(event, WindowEvent::CloseRequested { .. }) {
                window.app_handle().exit(0);
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_state,
            start_timer,
            pause_timer,
            reset_timer,
            skip_phase,
            save_settings,
            set_builtin_image,
            import_image,
            preview_overlay,
            current_overlay,
            hide_overlay
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
