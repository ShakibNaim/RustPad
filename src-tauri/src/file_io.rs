use std::collections::HashSet;
use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use sha2::{Digest, Sha256};

/// Maximum single file payload accepted over IPC (50 MB safety bound).
pub const MAX_IPC_FILE_BYTES: u64 = 50 * 1024 * 1024;

/// Tracks canonical paths explicitly granted by the user via native Open/Save dialogs.
/// Prevents a compromised WebView from asking Rust to read or overwrite arbitrary files.
pub struct AllowedPaths {
    paths: Mutex<HashSet<PathBuf>>,
}

impl AllowedPaths {
    pub fn new() -> Self {
        Self {
            paths: Mutex::new(HashSet::new()),
        }
    }

    pub fn allow(&self, path: &Path) -> Result<PathBuf, String> {
        let canonical = fs::canonicalize(path)
            .map_err(|e| format_io_error(path, &e))?;
        if let Ok(mut set) = self.paths.lock() {
            set.insert(canonical.clone());
        }
        Ok(canonical)
    }

    pub fn allow_new_target(&self, path: &Path) -> Result<PathBuf, String> {
        if !path.is_absolute() {
            return Err("Invalid path: absolute path required".to_string());
        }
        let parent = path
            .parent()
            .ok_or_else(|| "Invalid path: missing parent directory".to_string())?;
        let file_name = path
            .file_name()
            .ok_or_else(|| "Invalid path: missing file name".to_string())?;
        let canonical_parent = fs::canonicalize(parent)
            .map_err(|e| format_io_error(parent, &e))?;
        let normalized = canonical_parent.join(file_name);
        if let Ok(mut set) = self.paths.lock() {
            set.insert(normalized.clone());
        }
        Ok(normalized)
    }

    pub fn ensure_allowed(&self, path: &Path) -> Result<PathBuf, String> {
        if !path.is_absolute() {
            return Err("Invalid path: absolute path required".to_string());
        }
        let canonical = if path.exists() {
            fs::canonicalize(path).map_err(|e| format_io_error(path, &e))?
        } else {
            let parent = path
                .parent()
                .ok_or_else(|| "Invalid path: missing parent directory".to_string())?;
            let file_name = path
                .file_name()
                .ok_or_else(|| "Invalid path: missing file name".to_string())?;
            fs::canonicalize(parent)
                .map_err(|e| format_io_error(parent, &e))?
                .join(file_name)
        };
        let allowed = self
            .paths
            .lock()
            .map(|set| set.contains(&canonical))
            .unwrap_or(false);
        if !allowed {
            return Err("Access denied: file was not opened or approved by the user".to_string());
        }
        Ok(canonical)
    }
}

pub fn file_mtime_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

#[allow(dead_code)]
pub fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    let digest = hasher.finalize();
    let mut s = String::with_capacity(64);
    for b in digest {
        s.push_str(&format!("{:02x}", b));
    }
    s
}

pub fn format_io_error(path: &Path, err: &io::Error) -> String {
    match err.kind() {
        io::ErrorKind::PermissionDenied => format!("Access denied: {}", path.display()),
        io::ErrorKind::NotFound => format!("File not found: {}", path.display()),
        io::ErrorKind::InvalidInput | io::ErrorKind::InvalidData => {
            format!("Invalid path or data: {}", path.display())
        }
        _ => {
            let raw = err.to_string();
            if raw.to_lowercase().contains("being used") || raw.contains("32") {
                format!("File locked by another process: {}", path.display())
            } else if raw.to_lowercase().contains("space") {
                format!("Disk full while writing: {}", path.display())
            } else {
                format!("I/O error ({}): {}", path.display(), raw)
            }
        }
    }
}

pub fn read_file_bounded(path: &Path) -> Result<(Vec<u8>, u64, bool), String> {
    if !path.is_absolute() {
        return Err("Invalid path: absolute path required".to_string());
    }
    let meta = fs::metadata(path).map_err(|e| format_io_error(path, &e))?;
    if meta.is_dir() {
        return Err(format!("Invalid path: {} is a directory", path.display()));
    }
    if meta.len() > MAX_IPC_FILE_BYTES {
        return Err(format!(
            "File exceeds {} MB safety limit",
            MAX_IPC_FILE_BYTES / (1024 * 1024)
        ));
    }
    let bytes = fs::read(path).map_err(|e| format_io_error(path, &e))?;
    let read_only = meta.permissions().readonly();
    Ok((bytes, file_mtime_ms(&meta), read_only))
}

/// Atomic save strategy:
/// 1. Enforce MAX_IPC_FILE_BYTES write bound.
/// 2. Create a unique temp file exclusively (`create_new(true)`) in the destination directory.
/// 3. Flush and sync_all() before closing.
/// 4. Keep a recoverable `.rustpad.bak` until swap succeeds and roll back on error.
/// 5. Remove backup only after the new target is verified on disk.
pub fn save_file_atomic(target: &Path, bytes: &[u8]) -> Result<(u64, usize), String> {
    if !target.is_absolute() {
        return Err("Invalid path: absolute path required".to_string());
    }
    if (bytes.len() as u64) > MAX_IPC_FILE_BYTES {
        return Err(format!(
            "Save aborted: payload exceeds {} MB safety limit",
            MAX_IPC_FILE_BYTES / (1024 * 1024)
        ));
    }
    let dir = target
        .parent()
        .ok_or_else(|| "Invalid path: missing parent directory".to_string())?;
    let file_name = target
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "Invalid path: missing file name".to_string())?;

    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let pid = std::process::id();

    let tmp_path: PathBuf = dir.join(format!(".{}.{}.{}.rustpad.tmp", file_name, pid, nonce));
    let bak_path: PathBuf = dir.join(format!(".{}.{}.{}.rustpad.bak", file_name, pid, nonce));

    let write_res = (|| -> io::Result<()> {
        let mut tmp = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp_path)?;
        tmp.write_all(bytes)?;
        tmp.flush()?;
        tmp.sync_all()?;
        Ok(())
    })();

    if let Err(err) = write_res {
        let _ = fs::remove_file(&tmp_path);
        return Err(format_io_error(target, &err));
    }

    let existed = target.exists();
    if existed {
        if let Err(err) = fs::rename(target, &bak_path) {
            let _ = fs::remove_file(&tmp_path);
            return Err(format_io_error(target, &err));
        }
    }

    if let Err(err) = fs::rename(&tmp_path, target) {
        // Roll back backup immediately so original target is never lost
        if existed && bak_path.exists() {
            let _ = fs::rename(&bak_path, target);
        }
        let _ = fs::remove_file(&tmp_path);
        return Err(format_io_error(target, &err));
    }

    if existed {
        let _ = fs::remove_file(&bak_path);
    }

    let meta = fs::metadata(target).map_err(|e| format_io_error(target, &e))?;
    Ok((file_mtime_ms(&meta), bytes.len()))
}
