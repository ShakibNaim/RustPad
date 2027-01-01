use std::fs;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::encoding::{EncodingId, LineEnding};
use crate::file_io::save_file_atomic;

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
    pub font_size: u16,
    pub word_wrap: bool,
    pub tabs: Vec<SavedTabState>,
}

impl Default for SavedSession {
    fn default() -> Self {
        Self {
            schema_version: 1,
            active_tab_index: 0,
            font_size: 14,
            word_wrap: false,
            tabs: Vec::new(),
        }
    }
}

pub fn session_dir() -> PathBuf {
    #[cfg(windows)]
    {
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            return PathBuf::from(local).join("RustpadNative");
        }
    }
    if let Ok(home) = std::env::var("HOME") {
        return PathBuf::from(home).join(".rustpad-native");
    }
    std::env::temp_dir().join("rustpad-native")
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
