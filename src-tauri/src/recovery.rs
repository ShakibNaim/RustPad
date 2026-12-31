use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::file_io::save_file_atomic;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TabCursorDto {
    pub anchor: usize,
    pub head: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecoverySnapshotDto {
    pub snapshot_id: String,
    pub tab_id: String,
    pub title: String,
    pub file_path: Option<String>,
    pub doc_generation: u64,
    pub saved_content_hash: String,
    pub snapshot_content_hash: String,
    pub content: String,
    pub encoding: String,
    pub line_ending: String,
    pub language_id: String,
    pub cursor: TabCursorDto,
    pub scroll_top: f64,
    pub is_dirty: bool,
    pub saved_at: u64,
}

fn sanitize_id(id: &str) -> Result<String, String> {
    if id.is_empty() || id.len() > 128 {
        return Err("Invalid path: snapshot id out of bounds".to_string());
    }
    if !id
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err("Invalid path: snapshot id contains disallowed characters".to_string());
    }
    Ok(id.to_string())
}

/// Strict monotonic eligibility check preventing stale snapshots from ever
/// overwriting newer document versions or successfully saved files.
pub fn is_snapshot_newer_than_disk(
    snap: &RecoverySnapshotDto,
    current_generation: u64,
    current_saved_hash: &str,
    disk_content_hash: Option<&str>,
) -> bool {
    if !snap.is_dirty {
        return false;
    }
    if snap.doc_generation < current_generation {
        return false;
    }
    if let Some(disk_hash) = disk_content_hash {
        if snap.snapshot_content_hash == disk_hash {
            return false;
        }
        if snap.saved_content_hash != current_saved_hash && snap.doc_generation <= current_generation
        {
            return false;
        }
    }
    true
}

pub fn write_snapshot(
    recovery_dir: &Path,
    snap: &RecoverySnapshotDto,
    max_snapshots: usize,
) -> Result<(), String> {
    fs::create_dir_all(recovery_dir).map_err(|e| e.to_string())?;
    let safe_id = sanitize_id(&snap.snapshot_id)?;
    let target = recovery_dir.join(format!("{}.json", safe_id));
    let json = serde_json::to_vec(snap).map_err(|e| e.to_string())?;
    save_file_atomic(&target, &json)?;
    prune_snapshots(recovery_dir, max_snapshots.max(1).min(500));
    Ok(())
}

pub fn list_snapshots(recovery_dir: &Path) -> Vec<RecoverySnapshotDto> {
    let Ok(entries) = fs::read_dir(recovery_dir) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for entry in entries.flatten() {
        let path: PathBuf = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        if let Ok(meta) = fs::metadata(&path) {
            if meta.len() > crate::file_io::MAX_IPC_FILE_BYTES {
                continue;
            }
        }
        if let Ok(bytes) = fs::read(&path) {
            if let Ok(snap) = serde_json::from_slice::<RecoverySnapshotDto>(&bytes) {
                out.push(snap);
            }
            // Corrupt/partial JSON is safely skipped without destroying other snapshots
        }
    }
    out.sort_by(|a, b| b.saved_at.cmp(&a.saved_at));
    out
}

pub fn delete_snapshot(recovery_dir: &Path, snapshot_id: &str) -> Result<(), String> {
    let safe_id = sanitize_id(snapshot_id)?;
    let path = recovery_dir.join(format!("{}.json", safe_id));
    if path.exists() {
        fs::remove_file(path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

fn prune_snapshots(recovery_dir: &Path, max_snapshots: usize) {
    let snaps = list_snapshots(recovery_dir);
    if snaps.len() <= max_snapshots {
        return;
    }
    for old in &snaps[max_snapshots..] {
        let _ = delete_snapshot(recovery_dir, &old.snapshot_id);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_snap(gen: u64, saved_hash: &str, snap_hash: &str) -> RecoverySnapshotDto {
        RecoverySnapshotDto {
            snapshot_id: "snap-1".into(),
            tab_id: "tab-1".into(),
            title: "main.rs".into(),
            file_path: Some("C:\\work\\main.rs".into()),
            doc_generation: gen,
            saved_content_hash: saved_hash.into(),
            snapshot_content_hash: snap_hash.into(),
            content: "fn main() {}".into(),
            encoding: "utf-8".into(),
            line_ending: "LF".into(),
            language_id: "rust".into(),
            cursor: TabCursorDto { anchor: 0, head: 0 },
            scroll_top: 0.0,
            is_dirty: true,
            saved_at: 1000,
        }
    }

    #[test]
    fn rejects_stale_generation_snapshot() {
        let snap = sample_snap(2, "aaa", "bbb");
        assert!(!is_snapshot_newer_than_disk(&snap, 5, "ccc", Some("ccc")));
    }

    #[test]
    fn rejects_snapshot_matching_saved_disk() {
        let snap = sample_snap(5, "aaa", "diskhash");
        assert!(!is_snapshot_newer_than_disk(&snap, 5, "aaa", Some("diskhash")));
    }

    #[test]
    fn accepts_newer_dirty_snapshot() {
        let snap = sample_snap(6, "aaa", "dirtyhash");
        assert!(is_snapshot_newer_than_disk(&snap, 5, "aaa", Some("diskhash")));
    }
}
