use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

use crate::encoding::{encode_text, EncodingId, LineEnding};
use crate::file_io::{
    file_mtime_ms, read_file_bounded, save_file_atomic, AllowedPaths, MAX_IPC_FILE_BYTES,
};
use crate::recovery::{delete_snapshot, list_snapshots, write_snapshot, RecoverySnapshotDto};
use crate::watcher::WatcherRegistry;

#[derive(Debug, Serialize)]
pub struct FileOpenDto {
    pub title: String,
    pub file_path: String,
    pub raw_bytes: Vec<u8>,
    pub mtime_ms: u64,
    pub read_only: bool,
}

#[derive(Debug, Deserialize)]
pub struct SaveAtomicRequest {
    pub path: String,
    pub content: String,
    pub encoding: EncodingId,
    pub line_ending: LineEnding,
    pub expected_mtime_ms: Option<u64>,
}

#[derive(Debug, Deserialize)]
pub struct SaveAsRequest {
    pub suggested_name: String,
    pub content: String,
    pub encoding: EncodingId,
    pub line_ending: LineEnding,
}

#[derive(Debug, Serialize)]
pub struct SaveResultDto {
    pub title: String,
    pub file_path: String,
    pub mtime_ms: u64,
    pub bytes_written: usize,
}

#[derive(Debug, Serialize)]
pub struct ExternalStateDto {
    pub changed: bool,
    pub is_deleted: bool,
    pub mtime_ms: Option<u64>,
    pub raw_bytes: Option<Vec<u8>>,
}

fn app_data_subdir(app: &AppHandle, name: &str) -> Result<PathBuf, String> {
    let base = app
        .path()
        .app_local_data_dir()
        .map_err(|e| e.to_string())?;
    let dir = base.join(name);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

fn sanitize_cache_key(tab_id: &str) -> Result<String, String> {
    if tab_id.is_empty()
        || tab_id.len() > 128
        || !tab_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err("Invalid path: invalid cache key".to_string());
    }
    Ok(tab_id.to_string())
}

#[tauri::command]
pub async fn open_file_dialog(
    app: AppHandle,
    allowed: State<'_, AllowedPaths>,
) -> Result<Option<Vec<FileOpenDto>>, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("Open in Rustpad")
        .blocking_pick_files();

    let Some(paths) = picked else {
        return Ok(None);
    };

    let mut results = Vec::with_capacity(paths.len());
    for file_path in paths {
        let p = file_path.into_path().map_err(|e| e.to_string())?;
        let canonical = allowed.allow(&p)?;
        let (raw_bytes, mtime_ms, read_only) = read_file_bounded(&canonical)?;
        let title = canonical
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("Untitled.txt")
            .to_string();
        results.push(FileOpenDto {
            title,
            file_path: canonical.to_string_lossy().to_string(),
            raw_bytes,
            mtime_ms,
            read_only,
        });
    }
    Ok(Some(results))
}

#[tauri::command]
pub async fn read_file_bytes(
    allowed: State<'_, AllowedPaths>,
    path: String,
) -> Result<FileOpenDto, String> {
    let canonical = allowed.ensure_allowed(Path::new(&path))?;
    let (raw_bytes, mtime_ms, read_only) = read_file_bounded(&canonical)?;
    let title = canonical
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Untitled.txt")
        .to_string();
    Ok(FileOpenDto {
        title,
        file_path: canonical.to_string_lossy().to_string(),
        raw_bytes,
        mtime_ms,
        read_only,
    })
}

#[tauri::command]
pub async fn save_file_atomic_cmd(
    allowed: State<'_, AllowedPaths>,
    request: SaveAtomicRequest,
) -> Result<SaveResultDto, String> {
    let canonical = allowed.ensure_allowed(Path::new(&request.path))?;
    // Guard against silent overwrite if file changed externally since last read/save
    if let (Some(expected), Ok(meta)) = (request.expected_mtime_ms, fs::metadata(&canonical)) {
        let actual = file_mtime_ms(&meta);
        if actual > expected {
            return Err("File was modified externally on disk; reload or compare before saving.".to_string());
        }
    }
    let bytes = encode_text(&request.content, request.encoding, request.line_ending);
    let (mtime_ms, bytes_written) = save_file_atomic(&canonical, &bytes)?;
    let title = canonical
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Untitled.txt")
        .to_string();
    Ok(SaveResultDto {
        title,
        file_path: canonical.to_string_lossy().to_string(),
        mtime_ms,
        bytes_written,
    })
}

#[tauri::command]
pub async fn save_file_as_dialog(
    app: AppHandle,
    allowed: State<'_, AllowedPaths>,
    request: SaveAsRequest,
) -> Result<Option<SaveResultDto>, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("Save As")
        .set_file_name(&request.suggested_name)
        .blocking_save_file();

    let Some(target) = picked else {
        return Ok(None);
    };
    let p = target.into_path().map_err(|e| e.to_string())?;
    let canonical = allowed.allow_new_target(&p)?;
    let bytes = encode_text(&request.content, request.encoding, request.line_ending);
    let (mtime_ms, bytes_written) = save_file_atomic(&canonical, &bytes)?;
    let title = canonical
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("Untitled.txt")
        .to_string();
    Ok(Some(SaveResultDto {
        title,
        file_path: canonical.to_string_lossy().to_string(),
        mtime_ms,
        bytes_written,
    }))
}

#[tauri::command]
pub async fn check_file_external_state(
    allowed: State<'_, AllowedPaths>,
    path: String,
    last_mtime_ms: Option<u64>,
) -> Result<ExternalStateDto, String> {
    let canonical = allowed.ensure_allowed(Path::new(&path))?;
    if !canonical.exists() {
        return Ok(ExternalStateDto {
            changed: true,
            is_deleted: true,
            mtime_ms: None,
            raw_bytes: None,
        });
    }
    let meta = fs::metadata(&canonical).map_err(|e| e.to_string())?;
    let actual = file_mtime_ms(&meta);
    if let Some(prev) = last_mtime_ms {
        if actual <= prev {
            return Ok(ExternalStateDto {
                changed: false,
                is_deleted: false,
                mtime_ms: Some(actual),
                raw_bytes: None,
            });
        }
    }
    let (bytes, _, _) = read_file_bounded(&canonical)?;
    Ok(ExternalStateDto {
        changed: true,
        is_deleted: false,
        mtime_ms: Some(actual),
        raw_bytes: Some(bytes),
    })
}

#[tauri::command]
pub fn watch_file(
    app: AppHandle,
    allowed: State<'_, AllowedPaths>,
    registry: State<'_, WatcherRegistry>,
    tab_id: String,
    path: String,
) -> Result<(), String> {
    let canonical = allowed.ensure_allowed(Path::new(&path))?;
    registry.watch_tab(app, tab_id, canonical.to_string_lossy().to_string())
}

#[tauri::command]
pub fn unwatch_file(registry: State<'_, WatcherRegistry>, tab_id: String) {
    registry.unwatch_tab(&tab_id);
}

#[tauri::command]
pub fn write_doc_cache(app: AppHandle, tab_id: String, content: String) -> Result<(), String> {
    let dir = app_data_subdir(&app, "cache")?;
    let key = sanitize_cache_key(&tab_id)?;
    let target = dir.join(format!("{}.buf", key));
    save_file_atomic(&target, content.as_bytes())?;
    Ok(())
}

#[tauri::command]
pub fn read_doc_cache(app: AppHandle, tab_id: String) -> Result<Option<String>, String> {
    let dir = app_data_subdir(&app, "cache")?;
    let key = sanitize_cache_key(&tab_id)?;
    let target = dir.join(format!("{}.buf", key));
    if !target.exists() {
        return Ok(None);
    }
    let meta = fs::metadata(&target).map_err(|e| e.to_string())?;
    if meta.len() > MAX_IPC_FILE_BYTES {
        return Err("Cached buffer exceeds safety limit".to_string());
    }
    let text = fs::read_to_string(target).map_err(|e| e.to_string())?;
    Ok(Some(text))
}

#[tauri::command]
pub fn delete_doc_cache(app: AppHandle, tab_id: String) -> Result<(), String> {
    let dir = app_data_subdir(&app, "cache")?;
    let key = sanitize_cache_key(&tab_id)?;
    let target = dir.join(format!("{}.buf", key));
    if target.exists() {
        fs::remove_file(target).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
pub fn write_recovery_snapshot(
    app: AppHandle,
    snapshot: RecoverySnapshotDto,
    max_snapshots: usize,
) -> Result<(), String> {
    let dir = app_data_subdir(&app, "recovery")?;
    write_snapshot(&dir, &snapshot, max_snapshots)
}

#[tauri::command]
pub fn list_recovery_snapshots(app: AppHandle) -> Result<Vec<RecoverySnapshotDto>, String> {
    let dir = app_data_subdir(&app, "recovery")?;
    Ok(list_snapshots(&dir))
}

#[tauri::command]
pub fn delete_recovery_snapshot(app: AppHandle, snapshot_id: String) -> Result<(), String> {
    let dir = app_data_subdir(&app, "recovery")?;
    delete_snapshot(&dir, &snapshot_id)
}

#[tauri::command]
pub fn clear_recovery_store(app: AppHandle) -> Result<(), String> {
    let cache = app_data_subdir(&app, "cache")?;
    let rec = app_data_subdir(&app, "recovery")?;
    let _ = fs::remove_dir_all(&cache);
    let _ = fs::remove_dir_all(&rec);
    fs::create_dir_all(&cache).map_err(|e| e.to_string())?;
    fs::create_dir_all(&rec).map_err(|e| e.to_string())?;
    Ok(())
}
