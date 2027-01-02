//! A non-activating companion window. The anchor is at the feet, so changing
//! sizes never moves the perch. Save on resize or drop, not on each mouse move.
use crate::{clamp_window_rect_to_monitors, StorageState};
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};

const LABEL: &str = "xiaoyu";
const KEY: &str = "desktop.xiaoyu.anchor.v1";
type Rect = (f64, f64, f64, f64);

#[derive(Clone, Copy, Deserialize, Serialize)]
struct Anchor {
    x: f64,
    y: f64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Config {
    enabled: bool,
    hidden: bool,
    #[serde(default)]
    announce: bool,
    always_on_top: bool,
    click_through: bool,
    size: u16,
}

fn work_area(m: &tauri::Monitor) -> Rect {
    let area = m.work_area();
    let scale = m.scale_factor();
    (
        area.position.x as f64 / scale,
        area.position.y as f64 / scale,
        area.size.width as f64 / scale,
        area.size.height as f64 / scale,
    )
}

fn placement(anchor: Option<Anchor>, w: f64, h: f64, areas: &[Rect], primary: Rect) -> (f64, f64) {
    anchor
        .and_then(|p| clamp_window_rect_to_monitors(p.x - w * 0.5, p.y - h, w, h, areas))
        .unwrap_or_else(|| {
            let (x, y, width, height) = primary;
            (
                x + (width - w - 32.).max(0.),
                y + (height - h - 12.).max(0.),
            )
        })
}

fn place(
    app: &AppHandle,
    win: &WebviewWindow,
    anchor: Option<Anchor>,
    w: f64,
    h: f64,
    save: bool,
) -> Result<(), String> {
    let areas: Vec<_> = app
        .available_monitors()
        .map_err(|e| e.to_string())?
        .iter()
        .map(work_area)
        .collect();
    let primary = app
        .primary_monitor()
        .ok()
        .flatten()
        .as_ref()
        .map(work_area)
        .or_else(|| areas.first().copied())
        .unwrap_or((0., 0., 960., 640.));
    let (x, y) = placement(anchor, w, h, &areas, primary);
    win.set_position(LogicalPosition::new(x, y))
        .map_err(|e| e.to_string())?;
    if save {
        let value = serde_json::to_string(&Anchor {
            x: x + w * 0.5,
            y: y + h,
        })
        .map_err(|e| e.to_string())?;
        app.state::<Arc<StorageState>>().kv_set(KEY, &value)?;
    }
    Ok(())
}

#[tauri::command]
pub async fn echo_sys_xiaoyu_configure(
    app: AppHandle,
    window: WebviewWindow,
    config: Config,
) -> Result<(), String> {
    if window.label() != "main" {
        return Err("Main window required".into());
    }
    if !config.enabled || !config.announce {
        if let Some(overlay) = app.get_webview_window(FEATHER) {
            let _ = overlay.destroy();
        }
    }
    let existing = app.get_webview_window(LABEL);
    if !config.enabled {
        if let Some(win) = existing {
            win.destroy().map_err(|e| e.to_string())?;
        }
        return Ok(());
    }
    let w = f64::from(config.size.clamp(144, 288));
    let h = w * 5. / 6.;
    let new = existing.is_none();
    let win = if let Some(win) = existing {
        win
    } else {
        let win = WebviewWindowBuilder::new(
            &app,
            LABEL,
            WebviewUrl::App("index.html?window=xiaoyu".into()),
        )
        .title("Feather · 小羽")
        .inner_size(w, h)
        .decorations(false)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .transparent(true)
        .background_color(tauri::window::Color(0, 0, 0, 0))
        .shadow(false)
        .skip_taskbar(true)
        .always_on_top(config.always_on_top)
        .focused(false)
        .focusable(false)
        .accept_first_mouse(true)
        .visible(false)
        .disable_drag_drop_handler()
        .build()
        .map_err(|e| e.to_string())?;
        let handle = app.clone();
        win.on_window_event(move |event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = handle.emit_to("main", "xiaoyu://command", "hide");
            }
        });
        win
    };
    let scale = win.scale_factor().map_err(|e| e.to_string())?;
    let old = win
        .inner_size()
        .map_err(|e| e.to_string())?
        .to_logical::<f64>(scale);
    if new || (old.width - w).abs() > 1. {
        let anchor = if new {
            app.state::<Arc<StorageState>>()
                .kv_get(KEY)
                .ok()
                .flatten()
                .and_then(|s| serde_json::from_str::<Anchor>(&s).ok())
        } else {
            let p = win
                .outer_position()
                .map_err(|e| e.to_string())?
                .to_logical::<f64>(scale);
            win.set_size(LogicalSize::new(w, h))
                .map_err(|e| e.to_string())?;
            Some(Anchor {
                x: p.x + old.width * 0.5,
                y: p.y + old.height,
            })
        };
        place(&app, &win, anchor, w, h, !new)?;
    }
    win.set_always_on_top(config.always_on_top)
        .map_err(|e| e.to_string())?;
    win.set_ignore_cursor_events(config.click_through)
        .map_err(|e| e.to_string())?;
    if config.announce {
        // A failed overlay must never prevent the companion from opening.
        if let Ok(overlay) = feather_window(&app, &win, config.always_on_top) {
            if config.hidden || (old.width - w).abs() > 1. {
                let _ = overlay.hide();
            } else if overlay.is_visible().unwrap_or(false) {
                let _ = show_at_pet_level(&win, &overlay);
            }
        }
    }
    if config.hidden {
        win.hide()
    } else if new || !win.is_visible().unwrap_or(false) {
        win.show()
    } else {
        Ok(())
    }
    .map_err(|e| e.to_string())
}

const FEATHER: &str = "xiaoyu-feather";
const WIDTH: f64 = 304.;
const HEIGHT: f64 = 332.;

fn feather_window(app: &AppHandle, pet: &WebviewWindow, top: bool) -> tauri::Result<WebviewWindow> {
    if let Some(win) = app.get_webview_window(FEATHER) {
        win.set_always_on_top(top)?;
        return Ok(win);
    }
    let win = WebviewWindowBuilder::new(
        app,
        FEATHER,
        WebviewUrl::App("index.html?window=xiaoyu-feather".into()),
    )
    .parent(pet)?
    .title("Feather · 飞羽报幕")
    .inner_size(WIDTH, HEIGHT)
    .decorations(false)
    .resizable(false)
    .transparent(true)
    .background_color(tauri::window::Color(0, 0, 0, 0))
    .shadow(false)
    .skip_taskbar(true)
    .always_on_top(top)
    .focused(false)
    .focusable(false)
    .visible(false)
    .disable_drag_drop_handler()
    .build()?;
    win.set_ignore_cursor_events(true)?;
    Ok(win)
}

// Tauri's show() calls makeKeyAndOrderFront on macOS, which can put the
// announcement above unrelated windows even at the normal window level.
#[cfg(target_os = "macos")]
fn show_at_pet_level(pet: &WebviewWindow, overlay: &WebviewWindow) -> tauri::Result<()> {
    use objc2_app_kit::{NSWindow, NSWindowOrderingMode};
    let bird = pet.clone();
    let feather = overlay.clone();
    pet.run_on_main_thread(move || {
        let (Ok(bird), Ok(feather)) = (bird.ns_window(), feather.ns_window()) else {
            return;
        };
        // SAFETY: Tauri returns app-owned NSWindows. Both handles are obtained
        // and used synchronously on AppKit's main thread.
        let (bird, feather) = unsafe { (&*bird.cast::<NSWindow>(), &*feather.cast::<NSWindow>()) };
        if bird.isVisible() && bird.windowNumber() > 0 {
            feather.setLevel(bird.level());
            feather.orderWindow_relativeTo(NSWindowOrderingMode::Above, bird.windowNumber());
        }
    })
}

#[cfg(not(target_os = "macos"))]
fn show_at_pet_level(pet: &WebviewWindow, overlay: &WebviewWindow) -> tauri::Result<()> {
    #[cfg(not(target_os = "windows"))]
    let _ = pet;
    if !overlay.is_visible()? {
        overlay.show()?;
    }
    #[cfg(target_os = "windows")]
    if !pet.is_always_on_top()? {
        // ShowWindow can raise an owned window independently of its owner.
        // Insert it just above the pet without moving the owner or taking focus.
        use std::ffi::c_void;
        type Hwnd = *mut c_void;
        #[link(name = "user32")]
        extern "system" {
            fn GetWindow(hwnd: Hwnd, cmd: u32) -> Hwnd;
            fn GetWindowLongW(hwnd: Hwnd, index: i32) -> i32;
            fn SetWindowPos(
                hwnd: Hwnd,
                after: Hwnd,
                x: i32,
                y: i32,
                w: i32,
                h: i32,
                flags: u32,
            ) -> i32;
        }
        const GW_HWNDPREV: u32 = 3;
        const GWL_EXSTYLE: i32 = -20;
        const WS_EX_TOPMOST: i32 = 8;
        const SWP_NOSIZE: u32 = 1;
        const SWP_NOMOVE: u32 = 2;
        const SWP_NOACTIVATE: u32 = 0x10;
        const SWP_NOOWNERZORDER: u32 = 0x200;
        let bird = pet.hwnd()?.0;
        let feather = overlay.hwnd()?.0;
        // SAFETY: Both HWNDs belong to live Tauri windows. GetWindow returns
        // an opaque handle or null, never a pointer we dereference.
        unsafe {
            let above = GetWindow(bird, GW_HWNDPREV);
            if !above.is_null()
                && above != feather
                && GetWindowLongW(above, GWL_EXSTYLE) & WS_EX_TOPMOST == 0
            {
                let flags = SWP_NOSIZE | SWP_NOMOVE | SWP_NOACTIVATE | SWP_NOOWNERZORDER;
                if SetWindowPos(feather, above, 0, 0, 0, 0, flags) == 0 {
                    return Err(std::io::Error::last_os_error().into());
                }
            }
        }
    }
    Ok(())
}

// Keep the wing origin in overlay coordinates even when the screen edge
// pushes the feather sideways or the available space is below the pet.
fn flight_rect((x, y, w, h): Rect, (mx, my, mw, _): Rect) -> (f64, f64, f64, f64, bool) {
    let below = y - my < 104.;
    let left = (x + w * 166. / 360. - WIDTH / 2.).clamp(mx, (mx + mw - WIDTH).max(mx));
    let top = if below {
        y + h + 104. - HEIGHT
    } else {
        y - 104.
    };
    (left, top, x + w * 0.80 - left, y + h * 0.58 - top, below)
}

#[tauri::command]
pub fn echo_sys_xiaoyu_feather(
    app: AppHandle,
    window: WebviewWindow,
    show: bool,
) -> Result<(f64, f64, bool), String> {
    if window.label() != LABEL {
        return Err("Companion required".into());
    }
    let overlay = app.get_webview_window(FEATHER).ok_or("No feather")?;
    if !show || !window.is_visible().unwrap_or(false) {
        overlay.hide().map_err(|e| e.to_string())?;
        return Ok((0., 0., false));
    }
    let monitor = window
        .current_monitor()
        .map_err(|e| e.to_string())?
        .ok_or("No display")?;
    let scale = monitor.scale_factor();
    let p = window
        .outer_position()
        .map_err(|e| e.to_string())?
        .to_logical::<f64>(scale);
    let s = window
        .inner_size()
        .map_err(|e| e.to_string())?
        .to_logical::<f64>(scale);
    let (left, top, x, y, below) = flight_rect((p.x, p.y, s.width, s.height), work_area(&monitor));
    overlay
        .set_position(LogicalPosition::new(left, top))
        .map_err(|e| e.to_string())?;
    show_at_pet_level(&window, &overlay).map_err(|e| e.to_string())?;
    Ok((x, y, below))
}

#[tauri::command]
pub fn echo_sys_xiaoyu_drag(
    app: AppHandle,
    window: WebviewWindow,
    grab_x: f64,
    grab_y: f64,
    finish: bool,
) -> Result<(), String> {
    if window.label() != LABEL || !grab_x.is_finite() || !grab_y.is_finite() {
        return Err("Invalid drag".into());
    }
    let point = window.cursor_position().map_err(|e| e.to_string())?;
    let scale = window.scale_factor().map_err(|e| e.to_string())?;
    // AppKit's global mouse coordinates are scaled against the primary display.
    #[cfg(target_os = "macos")]
    let cursor_scale = app
        .primary_monitor()
        .ok()
        .flatten()
        .map_or(scale, |m| m.scale_factor());
    #[cfg(not(target_os = "macos"))]
    let cursor_scale = scale;
    let cursor = point.to_logical::<f64>(cursor_scale);
    let x = cursor.x - grab_x;
    let y = cursor.y - grab_y;
    if !finish {
        return window
            .set_position(LogicalPosition::new(x, y))
            .map_err(|e| e.to_string());
    }
    let s = window
        .inner_size()
        .map_err(|e| e.to_string())?
        .to_logical::<f64>(scale);
    place(
        &app,
        &window,
        Some(Anchor {
            x: x + s.width * 0.5,
            y: y + s.height,
        }),
        s.width,
        s.height,
        true,
    )
}

#[tauri::command]
pub async fn echo_sys_xiaoyu_reset(app: AppHandle) -> Result<(), String> {
    if let Some(overlay) = app.get_webview_window(FEATHER) {
        let _ = overlay.hide();
    }
    app.state::<Arc<StorageState>>().kv_delete(KEY)?;
    if let Some(win) = app.get_webview_window(LABEL) {
        let scale = win.scale_factor().map_err(|e| e.to_string())?;
        let s = win
            .inner_size()
            .map_err(|e| e.to_string())?
            .to_logical::<f64>(scale);
        place(&app, &win, None, s.width, s.height, false)?;
    }
    Ok(())
}

// Use the system's presentation mode, without enumerating applications or
// reading any screen contents. Immersive stages are handled by the main view.
#[tauri::command]
pub async fn echo_sys_xiaoyu_fullscreen(app: AppHandle) -> bool {
    #[cfg(target_os = "macos")]
    {
        use objc2::MainThreadMarker;
        use objc2_app_kit::{NSApplication, NSApplicationPresentationOptions as Options};
        let (tx, rx) = tokio::sync::oneshot::channel();
        if app
            .run_on_main_thread(move || {
                let active = MainThreadMarker::new().is_some_and(|mtm| {
                    NSApplication::sharedApplication(mtm)
                        .currentSystemPresentationOptions()
                        .intersects(Options::FullScreen | Options::HideMenuBar)
                });
                let _ = tx.send(active);
            })
            .is_err()
        {
            return false;
        }
        rx.await.unwrap_or(false)
    }
    #[cfg(target_os = "windows")]
    {
        let _ = app;
        #[link(name = "shell32")]
        extern "system" {
            fn SHQueryUserNotificationState(state: *mut i32) -> i32;
        }
        let mut mode = 0;
        unsafe { SHQueryUserNotificationState(&mut mode) == 0 && matches!(mode, 2..=4) }
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn flight_stays_on_display_and_starts_at_wing() {
        let screen = (-1440., 24., 1440., 876.);
        let (left, top, x, y, below) = flight_rect((-1440., 24., 192., 160.), screen);
        assert!(below);
        assert_eq!(left, -1440.);
        assert_eq!(left + x, -1440. + 192. * 0.8);
        assert!((top + y - (24. + 160. * 0.58)).abs() < 0.01);
        let (left, top, _, _, below) = flight_rect((-192., 740., 192., 160.), screen);
        assert!(!below);
        assert_eq!(left + WIDTH, 0.);
        assert_eq!(top, 636.);
    }
    #[test]
    fn size_changes_keep_the_feet_on_the_same_perch() {
        let screen = (0., 28., 1512., 890.);
        let anchor = Some(Anchor { x: 420., y: 760. });
        assert_eq!(
            placement(anchor, 192., 160., &[screen], screen),
            (324., 600.)
        );
        assert_eq!(
            placement(anchor, 252., 210., &[screen], screen),
            (294., 550.)
        );
    }
    #[test]
    fn keeps_drag_in_work_area_and_recovers_from_unplugged_monitors() {
        let primary = (0., 28., 1512., 890.);
        let external = (-1920., 0., 1920., 1080.);
        let saved = Some(Anchor {
            x: -1900.,
            y: 1100.,
        });
        assert_eq!(
            placement(saved, 192., 160., &[primary, external], primary),
            (-1920., 920.)
        );
        assert_eq!(
            placement(saved, 192., 160., &[primary], primary),
            (1288., 746.)
        );
    }
}
