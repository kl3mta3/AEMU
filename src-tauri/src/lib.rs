mod core;
mod db;
mod dialogs;
mod git;
mod host;
mod notify;
mod remote;
mod schedule;
mod server;
mod update;

use crate::core::{Core, Fail, Store};
use serde_json::Value;
use std::sync::Arc;

#[tauri::command]
async fn api(core: tauri::State<'_, Arc<Core>>, name: String, body: Option<Value>) -> Result<Value, Fail> {
    if name.starts_with("host") {
        return host::call(&name, body.unwrap_or(Value::Null)).await;
    }
    core.call(&name, body.unwrap_or(Value::Null)).await
}

#[tauri::command]
fn tray(app: tauri::AppHandle, text: String) {
    #[cfg(desktop)]
    if let Some(icon) = app.tray_by_id("main") {
        let short: String = text.chars().take(120).collect();
        let _ = icon.set_tooltip(Some(short));
    }
    #[cfg(not(desktop))]
    let _ = (app, text);
}

#[tauri::command]
fn changed(app: tauri::AppHandle, what: String) {
    use tauri::Emitter;
    let short: String = what.chars().filter(|c| c.is_ascii_alphanumeric()).take(20).collect();
    let _ = app.emit("aemu-changed", short);
}

#[tauri::command]
async fn open_window(app: tauri::AppHandle, kind: String, id: String, repo: String, branch: String, runner: Option<String>) -> Result<(), String> {
    #[cfg(desktop)]
    {
        use tauri::Manager;
        let plain = |text: &str| text.chars().all(|c| c.is_ascii_alphanumeric());
        let runner = runner.unwrap_or_default();
        let file = |text: &str| text.len() <= 120 && text.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c));
        let id_fine = if kind == "builder" { file(&id) } else { plain(&id) };
        if !["task", "saved", "monitor", "builder"].contains(&kind.as_str()) || !id_fine || !plain(&runner) || (kind == "monitor" && id.is_empty()) {
            return Err("That window cannot be opened".into());
        }
        let label = format!("{kind}-{}", if id.is_empty() { "new".to_string() } else { id.replace('.', "_") });
        if let Some(open) = app.get_webview_window(&label) {
            let _ = open.unminimize();
            let _ = open.set_focus();
            return Ok(());
        }
        let page = format!(
            "index.html?window={kind}&id={id}&runner={runner}&repo={}&branch={}",
            urlencoding::encode(&repo),
            urlencoding::encode(&branch)
        );
        let (title, width, height) = match kind.as_str() {
            "task" => ("AEMU: Scheduled Task", 620.0, 780.0),
            "monitor" => ("AEMU: Runner Monitor", 760.0, 820.0),
            "builder" => ("AEMU: Action Builder", 780.0, 860.0),
            _ => ("AEMU: Saved Event", 560.0, 640.0),
        };
        tauri::WebviewWindowBuilder::new(&app, label, tauri::WebviewUrl::App(page.into()))
            .title(title)
            .inner_size(width, height)
            .min_inner_size(460.0, 420.0)
            .build()
            .map(|_| ())
            .map_err(|error| error.to_string())
    }
    #[cfg(not(desktop))]
    {
        let _ = (app, kind, id, repo, branch, runner);
        Err("Separate windows are not available here".into())
    }
}

#[cfg(desktop)]
fn show(app: &tauri::AppHandle) {
    use tauri::Manager;
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[cfg(desktop)]
fn add_tray(app: &tauri::App) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
    let open = MenuItem::with_id(app, "open", "Open AEMU", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Close AEMU", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;
    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("AEMU")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|icon, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                show(icon.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

fn serve_only() {
    let runtime = tokio::runtime::Runtime::new().expect("could not start the runtime");
    runtime.block_on(async {
        let core = Arc::new(Core::new(Store::memory(), true));
        core.attach();
        host::start(core.clone());
        tokio::spawn(schedule::engine(core.clone()));
        let listener = server::bind(&core).expect("could not find a free port");
        println!("AEMU running at {}", core.base());
        server::serve(core, listener).await;
    });
}

pub fn run() {
    if cfg!(debug_assertions) && std::env::args().any(|arg| arg == "--serve") {
        serve_only();
        return;
    }
    if cfg!(debug_assertions) && std::env::args().any(|arg| arg == "--check") {
        let store = Store::desktop();
        println!("secrets: {}", store.kind());
        println!("saved sign-in found: {}", store.load("login").is_some());
        let sample = "x".repeat(400);
        store.save("selfcheck", Some(&sample));
        println!("save and load round trip: {}", store.load("selfcheck").as_deref() == Some(sample.as_str()));
        store.save("selfcheck", None);
        println!("removed after test: {}", store.load("selfcheck").is_none());
        let core = Core::new(store, false);
        println!("database opens: {}", core.settings()["missed"].is_string());
        return;
    }

    let trial = cfg!(debug_assertions) && std::env::args().any(|arg| arg == "--trial");
    let core = Arc::new(if trial { Core::new(Store::memory(), true) } else { Core::new(Store::desktop(), false) });
    core.attach();
    let managed = core.clone();
    let closing = core.clone();
    let builder = tauri::Builder::default();
    #[cfg(any(target_os = "windows", target_os = "linux"))]
    let builder = if trial && !std::env::args().any(|arg| arg == "--single") {
        builder
    } else {
        builder.plugin(tauri_plugin_single_instance::init(|app, args, _| {
            if !args.iter().any(|arg| arg == "--autostart") {
                show(app);
            }
        }))
    };
    builder
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(managed)
        .setup(move |app| {
            let listener = server::bind(&core)?;
            tauri::async_runtime::spawn(server::serve(core.clone(), listener));
            tauri::async_runtime::spawn(schedule::engine(core.clone()));
            let hosted = core.clone();
            tauri::async_runtime::spawn(async move {
                host::start(hosted);
            });
            let handle = app.handle().clone();
            core.set_notice(Box::new(move |title, body| {
                use tauri_plugin_notification::NotificationExt;
                let _ = handle.notification().builder().title(title).body(body).show();
            }));
            #[cfg(desktop)]
            {
                use tauri::Manager;
                add_tray(app)?;
                let hidden = core.settings()["startMinimized"] == true && std::env::args().any(|arg| arg == "--autostart");
                if let Some(window) = app.get_webview_window("main") {
                    if !hidden {
                        let _ = window.show();
                    }
                }
            }
            Ok(())
        })
        .on_window_event(move |window, event| {
            #[cfg(desktop)]
            {
                use tauri::Manager;
                match event {
                    tauri::WindowEvent::Resized(_) if window.is_minimized().unwrap_or(false) => {
                        let _ = window.hide();
                    }
                    tauri::WindowEvent::CloseRequested { api, .. } if window.label() == "main" && window.app_handle().tray_by_id("main").is_some() => {
                        api.prevent_close();
                        let _ = window.hide();
                        if closing.db.setting("trayTold") != Some(serde_json::json!(true)) {
                            let _ = closing.db.set_setting("trayTold", &serde_json::json!(true));
                            closing.tray_note("AEMU is still running", "Click its tray icon to open it again. Right-click the icon and choose Close AEMU to stop it.");
                        }
                    }
                    _ => {}
                }
            }
            #[cfg(not(desktop))]
            let _ = (window, event, &closing);
        })
        .invoke_handler(tauri::generate_handler![api, tray, open_window, changed, update::update_check, update::update_install])
        .build(tauri::generate_context!())
        .expect("error while running AEMU")
        .run(|app, event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = event {
                show(app);
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (app, event);
        });
}
