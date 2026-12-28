use super::{AppState, Shared, advance_phase, lock};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

fn deadline(s: &AppState) -> Option<Instant> {
    if !s.config.fullscreen_breaks {
        return None;
    }
    s.timer.break_deadline().filter(|end| *end > Instant::now())
}

pub(super) fn current(s: &AppState, label: &str) -> bool {
    s.protection.is_some_and(|(end, id)| {
        deadline(s) == Some(end) && label.starts_with(&format!("break-{id}-"))
    })
}

#[tauri::command]
pub async fn break_ready(window: WebviewWindow, state: State<'_, Shared>) -> Result<(), String> {
    if !current(&lock(&state), window.label()) {
        return Err("Break ended".into());
    }
    window.show().map_err(|e| e.to_string())?;
    let _ = window.set_focus();
    Ok(())
}

#[tauri::command]
pub fn end_break(app: AppHandle, window: WebviewWindow, state: State<'_, Shared>) {
    advance_phase(app, state, Some(window.label()));
}

fn open(app: &AppHandle, label: String, monitor: &tauri::Monitor) -> tauri::Result<WebviewWindow> {
    let window = WebviewWindowBuilder::new(app, label, WebviewUrl::App("index.html".into()))
        .title("Pomochan")
        .visible(false)
        .focused(false)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .shadow(false)
        .build()?;
    let origin = monitor.position();
    let size = monitor.size();
    let center = tauri::PhysicalPosition::new(
        f64::from(origin.x) + f64::from(size.width) / 2.0,
        f64::from(origin.y) + f64::from(size.height) / 2.0,
    );
    if let Err(error) = window.set_fullscreen_on_monitor(center) {
        let _ = window.destroy();
        return Err(error);
    }
    Ok(window)
}

pub fn watch(app: AppHandle) {
    thread::spawn(move || {
        let mut generation = 0u64;
        let mut screens: Vec<WebviewWindow> = Vec::new();
        let mut layout = Vec::new();
        let mut last_check = Instant::now();
        loop {
            thread::sleep(Duration::from_millis(200));
            let state = app.state::<Shared>();
            let (next, changed) = {
                let s = lock(&state);
                let next = deadline(&s);
                (next, next != s.protection.map(|(end, _)| end))
            };
            if !changed && (next.is_none() || last_check.elapsed() < Duration::from_secs(2)) {
                continue;
            }
            last_check = Instant::now();
            let monitors = if next.is_some() {
                match app.available_monitors() {
                    Ok(monitors) => monitors,
                    Err(_) if !changed => continue,
                    Err(_) => Vec::new(),
                }
            } else {
                Vec::new()
            };
            let mut positions: Vec<_> = monitors
                .iter()
                .map(|m| {
                    (
                        m.position().x,
                        m.position().y,
                        m.size().width,
                        m.size().height,
                    )
                })
                .collect();
            positions.sort_unstable();
            if !changed && positions == layout {
                continue;
            }
            {
                let mut s = lock(&state);
                if deadline(&s) != next {
                    continue;
                }
                generation += 1;
                s.protection = next.map(|end| (end, generation));
            }
            layout = positions;
            for window in screens.drain(..) {
                let _ = window.hide();
                let _ = window.destroy();
            }
            if next.is_none() {
                continue;
            }
            if let Some(popup) = app.get_webview_window("overlay") {
                let _ = popup.hide();
            }
            for (index, monitor) in monitors.iter().enumerate() {
                let label = format!("break-{generation}-{index}");
                if !current(&lock(&state), &label) {
                    break;
                }
                match open(&app, label, monitor) {
                    Ok(window) => screens.push(window),
                    Err(error) => eprintln!("Could not show break screen: {error}"),
                }
            }
            if screens.is_empty() {
                let fallback = {
                    let mut s = lock(&state);
                    if deadline(&s) != next {
                        continue;
                    }
                    let phase = s.timer.phase();
                    let image = s.config.images.get(phase).clone();
                    image.map(|image| {
                        let mut payload = s.payload_with(phase, image, None);
                        payload.minutes = s.timer.total_minutes();
                        payload
                    })
                };
                if let Some(payload) = fallback {
                    super::show_overlay(&app, payload);
                }
            }
        }
    });
}
