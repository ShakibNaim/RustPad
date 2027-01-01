use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::encoding::{EncodingId, LineEnding};
use crate::file_io::save_file_atomic;

fn default_font_family() -> String {
    "Cascadia Mono".to_string()
}
fn default_font_size() -> u16 {
    14
}
fn default_line_height_pct() -> u16 {
    158
}
fn default_line_numbers_policy() -> String {
    "auto".to_string()
}
fn default_tab_size() -> u8 {
    4
}
fn default_true() -> bool {
    true
}
fn default_startup_behavior() -> String {
    "restore".to_string()
}
fn default_encoding() -> EncodingId {
    EncodingId::Utf8
}
fn default_line_ending() -> LineEnding {
    LineEnding::Crlf
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SavedTabState {
    pub title: String,
    pub file_path: Option<String>,
    pub language_id: String,
    pub encoding: EncodingId,
    pub line_ending: LineEnding,
    pub line_numbers: bool,
    pub cursor_char: usize,
    pub doc_generation: u64,
    pub saved_content_hash: String,
    pub is_dirty: bool,
    pub unsaved_text: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SavedSession {
    pub schema_version: u32,
    pub active_tab_index: usize,
    #[serde(default = "default_font_family")]
    pub font_family: String,
    #[serde(default = "default_font_size")]
    pub font_size: u16,
    #[serde(default = "default_line_height_pct")]
    pub line_height_pct: u16,
    #[serde(default)]
    pub word_wrap: bool,
    #[serde(default = "default_line_numbers_policy")]
    pub line_numbers_policy: String, // "auto" | "on" | "off"
    #[serde(default = "default_tab_size")]
    pub tab_size: u8,
    #[serde(default = "default_true")]
    pub indent_with_spaces: bool,
    #[serde(default = "default_true")]
    pub show_status_bar: bool,
    #[serde(default = "default_true")]
    pub show_markdown_toolbar: bool,
    #[serde(default = "default_startup_behavior")]
    pub startup_behavior: String, // "restore" | "new"
    #[serde(default = "default_encoding")]
    pub default_encoding: EncodingId,
    #[serde(default = "default_line_ending")]
    pub default_line_ending: LineEnding,
    #[serde(default = "default_true")]
    pub recovery_enabled: bool,
    #[serde(default)]
    pub recent_files: Vec<String>,
    #[serde(default)]
    pub tabs: Vec<SavedTabState>,
}

impl Default for SavedSession {
    fn default() -> Self {
        Self {
            schema_version: 1,
            active_tab_index: 0,
            font_family: default_font_family(),
            font_size: default_font_size(),
            line_height_pct: default_line_height_pct(),
            word_wrap: false,
            line_numbers_policy: default_line_numbers_policy(),
            tab_size: default_tab_size(),
            indent_with_spaces: true,
            show_status_bar: true,
            show_markdown_toolbar: true,
            startup_behavior: default_startup_behavior(),
            default_encoding: default_encoding(),
            default_line_ending: default_line_ending(),
            recovery_enabled: true,
            recent_files: Vec::new(),
            tabs: Vec::new(),
        }
    }
}

pub fn session_dir() -> PathBuf {
    #[cfg(windows)]
    {
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            return PathBuf::from(local).join("Rustpad");
        }
    }
    if let Ok(home) = std::env::var("HOME") {
        return PathBuf::from(home).join(".rustpad");
    }
    std::env::temp_dir().join("rustpad")
}

fn session_file_path() -> PathBuf {
    session_dir().join("session.json")
}

pub fn load_session_from(path: &Path) -> SavedSession {
    let Ok(raw) = fs::read(path) else {
        return SavedSession::default();
    };
    let Ok(sess) = serde_json::from_slice::<SavedSession>(&raw) else {
        return SavedSession::default();
    };
    if sess.schema_version != 1 {
        return SavedSession::default();
    }
    sess
}

pub fn save_session_to(path: &Path, session: &SavedSession) -> Result<(), String> {
    let bytes = serde_json::to_vec(session).map_err(|e| format!("Failed to serialize session: {e}"))?;
    save_file_atomic(path, &bytes).map(|_| ())
}

pub fn clear_saved_session_at(path: &Path) {
    let _ = fs::remove_file(path);
}

pub fn load_session() -> SavedSession {
    load_session_from(&session_file_path())
}

pub fn save_session(session: &SavedSession) {
    let _ = save_session_to(&session_file_path(), session);
}

pub fn clear_saved_session() {
    clear_saved_session_at(&session_file_path());
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::time::{SystemTime, UNIX_EPOCH};

    static TEST_COUNTER: AtomicUsize = AtomicUsize::new(0);

    fn unique_session_path(label: &str) -> (PathBuf, PathBuf) {
        let id = TEST_COUNTER.fetch_add(1, Ordering::Relaxed);
        let nonce = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!(
            "rustpad_session_test_{label}_{}_{}_{}",
            std::process::id(),
            nonce,
            id
        ));
        fs::create_dir_all(&dir).expect("create temp session dir");
        let file = dir.join("session.json");
        (dir, file)
    }

    #[test]
    fn session_save_load_roundtrip_and_clear() {
        let (dir, path) = unique_session_path("roundtrip");

        let mut sess = SavedSession::default();
        sess.active_tab_index = 1;
        sess.font_size = 16;
        sess.word_wrap = true;
        sess.recent_files = vec!["C:\\notes\\todo.txt".to_string()];
        sess.tabs = vec![
            SavedTabState {
                title: "clean.rs".to_string(),
                file_path: Some("C:\\src\\clean.rs".to_string()),
                language_id: "rust".to_string(),
                encoding: EncodingId::Utf8,
                line_ending: LineEnding::Lf,
                line_numbers: true,
                cursor_char: 12,
                doc_generation: 3,
                saved_content_hash: "abc".to_string(),
                is_dirty: false,
                unsaved_text: None,
            },
            SavedTabState {
                title: "Untitled 2.txt".to_string(),
                file_path: None,
                language_id: "plain_text".to_string(),
                encoding: EncodingId::Utf8Bom,
                line_ending: LineEnding::Crlf,
                line_numbers: false,
                cursor_char: 7,
                doc_generation: 5,
                saved_content_hash: "def".to_string(),
                is_dirty: true,
                unsaved_text: Some("draft recovery text".to_string()),
            },
        ];

        save_session_to(&path, &sess).expect("save session");
        let loaded = load_session_from(&path);
        assert_eq!(loaded.schema_version, 1);
        assert_eq!(loaded.active_tab_index, 1);
        assert_eq!(loaded.font_size, 16);
        assert!(loaded.word_wrap);
        assert_eq!(loaded.recent_files, vec!["C:\\notes\\todo.txt"]);
        assert_eq!(loaded.tabs.len(), 2);
        assert_eq!(
            loaded.tabs[1].unsaved_text.as_deref(),
            Some("draft recovery text")
        );
        assert!(loaded.tabs[1].is_dirty);

        clear_saved_session_at(&path);
        assert!(!path.exists());
        assert!(load_session_from(&path).tabs.is_empty());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn session_recovers_safely_from_corrupt_json_and_unknown_schema() {
        let (dir, path) = unique_session_path("corrupt");

        fs::write(&path, b"{not valid json").expect("write corrupt json");
        let recovered = load_session_from(&path);
        assert_eq!(recovered.schema_version, 1);
        assert!(recovered.tabs.is_empty());

        fs::write(&path, br#"{"schema_version":99,"active_tab_index":4}"#)
            .expect("write unknown schema");
        let fallback = load_session_from(&path);
        assert_eq!(fallback.schema_version, 1);
        assert_eq!(fallback.active_tab_index, 0);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn session_applies_defaults_for_missing_optional_fields() {
        let (dir, path) = unique_session_path("defaults");
        fs::write(&path, br#"{"schema_version":1,"active_tab_index":0}"#)
            .expect("write minimal session");

        let loaded = load_session_from(&path);
        assert_eq!(loaded.font_family, "Cascadia Mono");
        assert_eq!(loaded.font_size, 14);
        assert_eq!(loaded.line_height_pct, 158);
        assert_eq!(loaded.tab_size, 4);
        assert!(loaded.indent_with_spaces);
        assert!(loaded.recovery_enabled);
        assert_eq!(loaded.default_encoding, EncodingId::Utf8);
        assert_eq!(loaded.default_line_ending, LineEnding::Crlf);

        let _ = fs::remove_dir_all(&dir);
    }
}
