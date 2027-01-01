use std::fs;
use std::path::PathBuf;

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

pub fn load_session() -> SavedSession {
    let path = session_dir().join("session.json");
    let Ok(raw) = fs::read(&path) else {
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

pub fn save_session(session: &SavedSession) {
    let path = session_dir().join("session.json");
    if let Ok(bytes) = serde_json::to_vec(session) {
        let _ = save_file_atomic(&path, &bytes);
    }
}

pub fn clear_saved_session() {
    let path = session_dir().join("session.json");
    let _ = fs::remove_file(&path);
}
