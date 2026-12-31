mod commands;
mod encoding;
mod file_io;
mod recovery;
mod watcher;

use file_io::AllowedPaths;
use watcher::WatcherRegistry;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AllowedPaths::new())
        .manage(WatcherRegistry::new())
        .invoke_handler(tauri::generate_handler![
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
