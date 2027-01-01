mod commands;
mod encoding;
mod file_io;
mod recovery;
mod watcher;
mod win_integration;

use commands::LaunchArgsState;
use file_io::AllowedPaths;
use tauri::{Emitter, Manager};
use watcher::WatcherRegistry;

/// Handles silent NSIS installer/uninstaller registry hooks before launching WebView2
/// or acquiring the single-instance lock, keeping one single source of truth.
pub fn handle_installer_cli() -> Option<i32> {
    let mut args = std::env::args().skip(1);
    let first = args.next()?;
    match first.as_str() {
        "--register-installer" => {
            let res = win_integration::repair_as_installer();
            Some(if res.ok { 0 } else { 1 })
        }
        "--unregister-installer" => {
            let res = win_integration::remove_as_installer();
            Some(if res.ok { 0 } else { 1 })
        }
        _ => None,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // Single-instance plugin MUST be registered first so secondary launches
        // route their file arguments straight into the running Rustpad window.
        .plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
            let args: Vec<String> = argv.into_iter().skip(1).collect();
            if !args.is_empty() {
                let state = app.state::<LaunchArgsState>();
                state.enqueue_args(args);
                let _ = app.emit("rustpad://launch-queue-updated", ());
            }
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(AllowedPaths::new())
        .manage(WatcherRegistry::new())
        .manage(LaunchArgsState::new())
        .invoke_handler(tauri::generate_handler![
            commands::take_launch_payload,
            commands::get_windows_integration_status,
            commands::repair_windows_integration,
            commands::remove_windows_integration,
            commands::open_windows_default_apps,
            commands::open_file_dialog,
            commands::read_file_bytes,
            commands::save_file_atomic_cmd,
            commands::save_file_as_dialog,
            commands::check_file_external_state,
            commands::watch_file,
            commands::unwatch_file,
            commands::write_doc_cache,
            commands::read_doc_cache,
            commands::delete_doc_cache,
            commands::write_recovery_snapshot,
            commands::list_recovery_snapshots,
            commands::delete_recovery_snapshot,
            commands::clear_recovery_store,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Rustpad");
}
