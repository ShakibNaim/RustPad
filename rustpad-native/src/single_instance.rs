use std::fs;
use std::io::{BufRead, BufReader, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use crate::session::session_dir;

fn lock_file_path() -> PathBuf {
    session_dir().join("instance.lock")
}

fn generate_token() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(1);
    format!("{:016x}{:08x}", nanos, std::process::id())
}

/// Attempts to hand CLI file arguments to an already-running `rustpad-native` instance.
/// Returns `true` if another instance accepted the handoff (and this secondary process should exit).
pub fn try_forward_to_running_instance(args: &[String]) -> bool {
    let lock_path = lock_file_path();
    let Ok(raw) = fs::read_to_string(&lock_path) else {
        return false;
    };
    let Some((port_str, token)) = raw.trim().split_once('|') else {
        return false;
    };
    let Ok(port) = port_str.parse::<u16>() else {
        return false;
    };
    let addr: SocketAddr = ([127, 0, 0, 1], port).into();
    let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(220)) else {
        return false;
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(400)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(400)));

    let file_args: Vec<String> = args
        .iter()
        .filter(|a| !a.starts_with('-') && !a.trim().is_empty())
        .cloned()
        .collect();
    let payload = format!("{token}|{}\n", serde_json::to_string(&file_args).unwrap_or_else(|_| "[]".into()));
    if stream.write_all(payload.as_bytes()).is_err() || stream.flush().is_err() {
        return false;
    }

    let mut ack = String::new();
    let mut reader = BufReader::new(stream);
    if reader.read_line(&mut ack).is_ok() && ack.trim() == "OK" {
        return true;
    }
    false
}

pub struct InstanceGuard {
    lock_path: PathBuf,
}

impl Drop for InstanceGuard {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.lock_path);
    }
}

/// Starts the single-instance loopback listener and invokes `on_files` on the UI thread
/// whenever a secondary Explorer launch forwards new file paths (or requests focus).
pub fn start_listener<F>(on_files: F) -> Option<InstanceGuard>
where
    F: Fn(Vec<String>) + Send + Sync + 'static,
{
    let listener = TcpListener::bind("127.0.0.1:0").ok()?;
    let port = listener.local_addr().ok()?.port();
    let token = generate_token();

    let dir = session_dir();
    let _ = fs::create_dir_all(&dir);
    let lock_path = lock_file_path();
    let _ = fs::write(&lock_path, format!("{port}|{token}"));

    let on_files = std::sync::Arc::new(on_files);
    std::thread::spawn(move || {
        for conn in listener.incoming().flatten() {
            let mut stream = conn;
            let _ = stream.set_read_timeout(Some(Duration::from_millis(500)));
            let mut line = String::new();
            let read_ok = {
                let mut reader = BufReader::new(&stream);
                reader.read_line(&mut line).is_ok()
            };
            if read_ok {
                if let Some((recv_tok, json_part)) = line.trim_end().split_once('|') {
                    if recv_tok == token {
                        let _ = stream.write_all(b"OK\n");
                        let _ = stream.flush();
                        let files: Vec<String> =
                            serde_json::from_str(json_part).unwrap_or_default();
                        on_files(files);
                    }
                }
            }
        }
    });

    Some(InstanceGuard { lock_path })
}
