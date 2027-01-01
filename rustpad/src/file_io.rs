use std::fs::{self, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use sha2::{Digest, Sha256};

/// Maximum file size on disk accepted in Rustpad (50 MB).
pub const MAX_DISK_FILE_BYTES: u64 = 50 * 1024 * 1024;

pub fn file_mtime_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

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

pub fn read_file_bounded(path: &Path) -> Result<(Vec<u8>, u64, bool, PathBuf), String> {
    let canonical = fs::canonicalize(path).map_err(|e| format_io_error(path, &e))?;
    let meta = fs::metadata(&canonical).map_err(|e| format_io_error(&canonical, &e))?;
    if !meta.is_file() {
        return Err(format!("Not a regular file: {}", canonical.display()));
    }
    if meta.len() > MAX_DISK_FILE_BYTES {
        let mb = (meta.len() as f64) / (1024.0 * 1024.0);
        return Err(format!(
            "File is {mb:.1} MB on disk, exceeding Rustpad's 50 MB on-disk limit."
        ));
    }
    let bytes = fs::read(&canonical).map_err(|e| format_io_error(&canonical, &e))?;
    let read_only = meta.permissions().readonly();
    Ok((bytes, file_mtime_ms(&meta), read_only, canonical))
}

/// Exclusive atomic write: temp file with PID+nonce -> sync_all -> .rustpad.bak swap -> rollback on failure.
pub fn save_file_atomic(target: &Path, bytes: &[u8]) -> Result<(u64, usize), String> {
    if (bytes.len() as u64) > MAX_DISK_FILE_BYTES {
        return Err("Save aborted: payload exceeds 50 MB safety limit.".to_string());
    }
    let dir = target
        .parent()
        .ok_or_else(|| "Invalid path: missing parent directory".to_string())?;
    fs::create_dir_all(dir).map_err(|e| format_io_error(target, &e))?;
    let file_name = target
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| "Invalid path: missing file name".to_string())?;

    let nonce = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let pid = std::process::id();

    let tmp_path = dir.join(format!(".{file_name}.{pid}.{nonce}.rustpad.tmp"));
    let bak_path = dir.join(format!(".{file_name}.{pid}.{nonce}.rustpad.bak"));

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
