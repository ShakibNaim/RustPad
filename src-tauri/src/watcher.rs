use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;

use notify::{RecommendedWatcher, RecursiveMode, Watcher};
use tauri::{AppHandle, Emitter};

/// Manages filesystem watchers strictly for currently open tabs.
/// Disposes watchers immediately when tabs close to prevent leaks or background polling.
pub struct WatcherRegistry {
    watchers: Mutex<HashMap<String, RecommendedWatcher>>,
}

impl WatcherRegistry {
    pub fn new() -> Self {
        Self {
            watchers: Mutex::new(HashMap::new()),
        }
    }

    pub fn watch_tab(&self, app: AppHandle, tab_id: String, path: String) -> Result<(), String> {
        let target = Path::new(&path);
        if !target.is_absolute() || !target.exists() {
            return Err("Invalid path: cannot watch non-existent file".to_string());
        }
        let emit_tab = tab_id.clone();
        let emit_path = path.clone();

        let mut watcher = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
            if let Ok(event) = res {
                if matches!(
                    event.kind,
                    notify::EventKind::Modify(_) | notify::EventKind::Remove(_)
                ) {
                    let _ = app.emit(
                        "rustpad://external-file-changed",
                        serde_json::json!({
                            "tabId": emit_tab,
                            "path": emit_path,
                        }),
                    );
                }
            }
        })
        .map_err(|e| e.to_string())?;

        watcher
            .watch(target, RecursiveMode::NonRecursive)
            .map_err(|e| e.to_string())?;

        if let Ok(mut map) = self.watchers.lock() {
            map.insert(tab_id, watcher);
        }
        Ok(())
    }

    pub fn unwatch_tab(&self, tab_id: &str) {
        if let Ok(mut map) = self.watchers.lock() {
            map.remove(tab_id);
        }
    }
}
