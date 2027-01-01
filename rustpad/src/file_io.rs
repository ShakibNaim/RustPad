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

fn check_size_limit(len: u64, context: &str) -> Result<(), String> {
    if len > MAX_DISK_FILE_BYTES {
        let mb = (len as f64) / (1024.0 * 1024.0);
        return Err(format!(
            "{context} is {mb:.1} MB, exceeding Rustpad's 50 MB limit."
        ));
    }
    Ok(())
}

pub fn read_file_bounded(path: &Path) -> Result<(Vec<u8>, u64, bool, PathBuf), String> {
    let canonical = fs::canonicalize(path).map_err(|e| format_io_error(path, &e))?;
    let meta = fs::metadata(&canonical).map_err(|e| format_io_error(&canonical, &e))?;
    if !meta.is_file() {
        return Err(format!("Not a regular file: {}", canonical.display()));
    }
    check_size_limit(meta.len(), "File on disk")?;
    let bytes = fs::read(&canonical).map_err(|e| format_io_error(&canonical, &e))?;
    let read_only = meta.permissions().readonly();
    Ok((bytes, file_mtime_ms(&meta), read_only, canonical))
}

/// Exclusive atomic write: temp file with PID+nonce -> sync_all -> .rustpad.bak swap -> rollback on failure.
pub fn save_file_atomic(target: &Path, bytes: &[u8]) -> Result<(u64, usize), String> {
    check_size_limit(bytes.len() as u64, "Save aborted: payload")?;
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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::encoding::{decode_bytes, encode_text, EncodingId, LineEnding};
    use std::sync::atomic::{AtomicUsize, Ordering};

    static TEST_COUNTER: AtomicUsize = AtomicUsize::new(0);

    fn unique_temp_dir(label: &str) -> PathBuf {
        let id = TEST_COUNTER.fetch_add(1, Ordering::Relaxed);
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!(
            "rustpad_fileio_test_{label}_{}_{}_{}",
            std::process::id(),
            nonce,
            id
        ));
        fs::create_dir_all(&dir).expect("create temp test dir");
        dir
    }

    #[test]
    fn save_and_reopen_roundtrip_leaves_no_temp_artifacts() {
        let dir = unique_temp_dir("roundtrip");
        let file_path = dir.join("note.txt");

        let initial = encode_text("Hello\nRustpad 🦀", EncodingId::Utf8Bom, LineEnding::Crlf);
        let (_, written) = save_file_atomic(&file_path, &initial).expect("initial save");
        assert_eq!(written, initial.len());

        let (read_back, _mtime, read_only, _canon) =
            read_file_bounded(&file_path).expect("reopen initial");
        assert!(!read_only);
        assert_eq!(read_back, initial);

        let decoded = decode_bytes(&read_back);
        assert_eq!(decoded.encoding, EncodingId::Utf8Bom);
        assert_eq!(decoded.line_ending, LineEnding::Crlf);
        assert_eq!(decoded.text_lf, "Hello\nRustpad 🦀");

        let updated = encode_text("Updated content\nLine 2", EncodingId::Utf8, LineEnding::Lf);
        save_file_atomic(&file_path, &updated).expect("overwrite save");

        let (read_back_2, _, _, _) = read_file_bounded(&file_path).expect("reopen updated");
        assert_eq!(read_back_2, updated);

        let entries: Vec<String> = fs::read_dir(&dir)
            .expect("list temp dir")
            .filter_map(|e| e.ok())
            .map(|e| e.file_name().to_string_lossy().to_string())
            .collect();
        assert_eq!(entries, vec!["note.txt".to_string()]);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn read_missing_file_and_directory_fail_gracefully() {
        let dir = unique_temp_dir("errors");
        let missing = dir.join("does_not_exist.txt");
        let err = read_file_bounded(&missing).expect_err("missing file must error");
        assert!(err.contains("File not found"), "unexpected error: {err}");

        let dir_err = read_file_bounded(&dir).expect_err("directory must error");
        assert!(
            dir_err.contains("Not a regular file"),
            "unexpected error: {dir_err}"
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn enforces_50mb_size_guard() {
        assert!(check_size_limit(MAX_DISK_FILE_BYTES, "File on disk").is_ok());
        let err = check_size_limit(MAX_DISK_FILE_BYTES + 1, "Save aborted: payload")
            .expect_err("over-limit size must be rejected");
        assert!(err.contains("50 MB"), "unexpected error: {err}");
    }

    #[test]
    fn reports_readonly_flag_on_reopen() {
        let dir = unique_temp_dir("readonly");
        let file_path = dir.join("locked.txt");
        save_file_atomic(&file_path, b"immutable").expect("seed file");

        let mut perms = fs::metadata(&file_path).expect("meta").permissions();
        perms.set_readonly(true);
        fs::set_permissions(&file_path, perms).expect("set readonly");

        let (_, _, read_only, _) = read_file_bounded(&file_path).expect("read readonly file");
        assert!(read_only);

        let mut restore = fs::metadata(&file_path).expect("meta").permissions();
        #[allow(clippy::permissions_set_readonly_false)]
        restore.set_readonly(false);
        let _ = fs::set_permissions(&file_path, restore);
        let _ = fs::remove_dir_all(&dir);
    }
}
