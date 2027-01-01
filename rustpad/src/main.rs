#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod editor;
mod encoding;
mod file_io;
mod languages;
mod markdown;
mod search;
mod session;
mod single_instance;
mod win_integration;

use std::cell::RefCell;
use std::cmp::{max, min};
use std::path::{Path, PathBuf};
use std::rc::Rc;
use std::time::{SystemTime, UNIX_EPOCH};

use arboard::Clipboard;
use rfd::FileDialog;
use ropey::Rope;
use slint::{Color, ComponentHandle, ModelRc, SharedString, VecModel};
use syntect::highlighting::ThemeSet;
use syntect::parsing::SyntaxSet;

use crate::editor::DocumentTab;
use crate::encoding::{decode_bytes, encode_text, EncodingId, LineEnding};
use crate::file_io::{read_file_bounded, save_file_atomic, sha256_hex};
use crate::languages::{detect_language, find_language_by_id, LANGUAGES};
use crate::markdown::{parse_markdown_blocks, MdBlockKind};
use crate::search::{find_all_in_rope, SearchMatch, SearchOptions};
use crate::session::{clear_saved_session, load_session, save_session, SavedSession, SavedTabState};

slint::include_modules!();

enum PendingCloseAction {
    SingleTab(usize),
    CloseAll,
    CloseOthers(usize),
    CloseRight(usize),
}

struct AppState {
    tabs: Vec<DocumentTab>,
    active_index: usize,
    scroll_top_line: usize,
    visible_rows: usize,
    font_family: String,
    font_size: u16,
    line_height_pct: u16,
    zoom_percent: i32,
    word_wrap: bool,
    line_numbers_policy: String, // "auto" | "on" | "off"
    tab_size: u8,
    indent_with_spaces: bool,
    show_status_bar: bool,
    show_markdown_toolbar: bool,
    startup_behavior: String, // "restore" | "new"
    default_encoding: EncodingId,
    default_line_ending: LineEnding,
    recovery_enabled: bool,
    recent_files: Vec<String>,
    lang_filter: String,
    untitled_counter: usize,
    pending_close: Option<PendingCloseAction>,
    syntax_set: SyntaxSet,
    theme_set: ThemeSet,
    find_opts: SearchOptions,
    find_matches: Vec<SearchMatch>,
    find_cursor: usize,
}

fn new_doc_with_defaults(index: usize, enc: EncodingId, eol: LineEnding, ln_policy: &str) -> DocumentTab {
    let mut doc = DocumentTab::new_untitled(index);
    doc.encoding = enc;
    doc.line_ending = eol;
    doc.line_numbers = match ln_policy {
        "on" => true,
        "off" => false,
        _ => false,
    };
    doc
}

fn effective_line_numbers(policy: &str, tab: &DocumentTab) -> bool {
    match policy {
        "on" => true,
        "off" => false,
        _ => tab.language().default_line_numbers,
    }
}

fn format_now_timestamp() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    // Howard Hinnant civil_from_days algorithm (UTC)
    let days = secs.div_euclid(86_400);
    let tod = secs.rem_euclid(86_400);
    let hour = tod / 3600;
    let minute = (tod % 3600) / 60;

    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if m <= 2 { y + 1 } else { y };
    format!("{year:04}-{m:02}-{d:02} {hour:02}:{minute:02}")
}

fn parse_encoding_label(label: &str) -> EncodingId {
    match label {
        "UTF-8 BOM" | "utf-8-bom" => EncodingId::Utf8Bom,
        "UTF-16 LE" | "utf-16le" => EncodingId::Utf16Le,
        "ANSI (Windows-1252)" | "ansi" => EncodingId::Ansi,
        _ => EncodingId::Utf8,
    }
}

fn parse_eol_label(label: &str) -> LineEnding {
    if label.starts_with("LF") {
        LineEnding::Lf
    } else if label.starts_with("CR") && !label.starts_with("CRLF") {
        LineEnding::Cr
    } else {
        LineEnding::Crlf
    }
}

fn eol_settings_label(eol: LineEnding) -> &'static str {
    match eol {
        LineEnding::Crlf => "CRLF (Windows)",
        LineEnding::Lf => "LF (Unix)",
        LineEnding::Cr => "CR (Classic)",
    }
}

fn count_words(rope: &Rope) -> usize {
    let mut words = 0usize;
    let mut in_word = false;
    for chunk in rope.chunks() {
        for ch in chunk.chars() {
            if ch.is_whitespace() {
                in_word = false;
            } else if !in_word {
                in_word = true;
                words += 1;
            }
        }
    }
    words
}

impl AppState {
    fn new() -> Self {
        let saved = load_session();
        let mut tabs = Vec::new();
        let mut untitled_counter = 0usize;

        if saved.startup_behavior != "new" {
            for t in &saved.tabs {
                if let Some(ref p) = t.file_path {
                    if !t.is_dirty {
                        if let Ok((bytes, _mtime, read_only, canonical)) = read_file_bounded(Path::new(p)) {
                            let decoded = decode_bytes(&bytes);
                            let spec = detect_language(&canonical.to_string_lossy());
                            let title = canonical
                                .file_name()
                                .and_then(|n| n.to_str())
                                .unwrap_or("Untitled.txt")
                                .to_string();
                            let saved_hash = sha256_hex(decoded.text_lf.as_bytes());
                            let mut doc = DocumentTab::new_untitled(1);
                            doc.title = title;
                            doc.file_path = Some(strip_verbatim(&canonical));
                            doc.rope = Rope::from_str(&decoded.text_lf);
                            doc.encoding = decoded.encoding;
                            doc.line_ending = decoded.line_ending;
                            doc.ambiguous_encoding = decoded.ambiguous;
                            doc.mixed_line_endings = decoded.mixed_line_endings;
                            doc.language_id = spec.id;
                            doc.line_numbers = effective_line_numbers(&saved.line_numbers_policy, &doc);
                            doc.read_only = read_only;
                            doc.saved_content_hash = saved_hash;
                            let pos = min(t.cursor_char, doc.rope.len_chars());
                            doc.anchor_char = pos;
                            doc.head_char = pos;
                            tabs.push(doc);
                            continue;
                        }
                    }
                }

                if let Some(ref text) = t.unsaved_text {
                    untitled_counter += 1;
                    let spec = find_language_by_id(&t.language_id);
                    let mut doc = DocumentTab::new_untitled(untitled_counter);
                    doc.title = t.title.clone();
                    doc.file_path = t.file_path.clone();
                    doc.rope = Rope::from_str(text);
                    doc.encoding = t.encoding;
                    doc.line_ending = t.line_ending;
                    doc.language_id = spec.id;
                    doc.line_numbers = effective_line_numbers(&saved.line_numbers_policy, &doc);
                    doc.doc_generation = t.doc_generation;
                    doc.saved_content_hash = t.saved_content_hash.clone();
                    doc.is_dirty = t.is_dirty;
                    let pos = min(t.cursor_char, doc.rope.len_chars());
                    doc.anchor_char = pos;
                    doc.head_char = pos;
                    tabs.push(doc);
                }
            }
        }

        if tabs.is_empty() {
            untitled_counter = 1;
            tabs.push(new_doc_with_defaults(
                1,
                saved.default_encoding,
                saved.default_line_ending,
                &saved.line_numbers_policy,
            ));
        }

        let active_index = min(saved.active_tab_index, tabs.len().saturating_sub(1));

        Self {
            tabs,
            active_index,
            scroll_top_line: 0,
            visible_rows: 32,
            font_family: saved.font_family,
            font_size: saved.font_size.clamp(10, 28),
            line_height_pct: saved.line_height_pct.clamp(125, 200),
            zoom_percent: 100,
            word_wrap: saved.word_wrap,
            line_numbers_policy: saved.line_numbers_policy,
            tab_size: match saved.tab_size {
                2 | 8 => saved.tab_size,
                _ => 4,
            },
            indent_with_spaces: saved.indent_with_spaces,
            show_status_bar: saved.show_status_bar,
            show_markdown_toolbar: saved.show_markdown_toolbar,
            startup_behavior: saved.startup_behavior,
            default_encoding: saved.default_encoding,
            default_line_ending: saved.default_line_ending,
            recovery_enabled: saved.recovery_enabled,
            recent_files: saved.recent_files.into_iter().take(10).collect(),
            lang_filter: String::new(),
            untitled_counter,
            pending_close: None,
            syntax_set: SyntaxSet::load_defaults_newlines(),
            theme_set: ThemeSet::load_defaults(),
            find_opts: SearchOptions {
                query: String::new(),
                match_case: false,
                whole_word: false,
                use_regex: false,
            },
            find_matches: Vec::new(),
            find_cursor: 0,
        }
    }

    fn active(&self) -> &DocumentTab {
        &self.tabs[self.active_index]
    }

    fn active_mut(&mut self) -> &mut DocumentTab {
        &mut self.tabs[self.active_index]
    }

    fn push_recent(&mut self, path: &str) {
        self.recent_files.retain(|p| !normalized_path_eq(p, path));
        self.recent_files.insert(0, path.to_string());
        self.recent_files.truncate(10);
    }

    fn apply_line_numbers_policy(&mut self) {
        let policy = self.line_numbers_policy.clone();
        for t in &mut self.tabs {
            t.line_numbers = effective_line_numbers(&policy, t);
        }
    }

    fn ensure_cursor_visible(&mut self) {
        let (line, _) = self.active().cursor_line_col();
        let line_idx = line.saturating_sub(1);
        if line_idx < self.scroll_top_line {
            self.scroll_top_line = line_idx;
        } else if line_idx >= self.scroll_top_line + self.visible_rows {
            self.scroll_top_line = line_idx + 1 - self.visible_rows;
        }
    }

    fn to_saved_session(&self) -> SavedSession {
        SavedSession {
            schema_version: 1,
            active_tab_index: self.active_index,
            font_family: self.font_family.clone(),
            font_size: self.font_size,
            line_height_pct: self.line_height_pct,
            word_wrap: self.word_wrap,
            line_numbers_policy: self.line_numbers_policy.clone(),
            tab_size: self.tab_size,
            indent_with_spaces: self.indent_with_spaces,
            show_status_bar: self.show_status_bar,
            show_markdown_toolbar: self.show_markdown_toolbar,
            startup_behavior: self.startup_behavior.clone(),
            default_encoding: self.default_encoding,
            default_line_ending: self.default_line_ending,
            recovery_enabled: self.recovery_enabled,
            recent_files: self.recent_files.clone(),
            tabs: if self.recovery_enabled {
                self.tabs
                    .iter()
                    .map(|t| SavedTabState {
                        title: t.title.clone(),
                        file_path: t.file_path.clone(),
                        language_id: t.language_id.to_string(),
                        encoding: t.encoding,
                        line_ending: t.line_ending,
                        line_numbers: t.line_numbers,
                        cursor_char: t.head_char,
                        doc_generation: t.doc_generation,
                        saved_content_hash: t.saved_content_hash.clone(),
                        is_dirty: t.is_dirty,
                        unsaved_text: if t.is_dirty || t.file_path.is_none() {
                            Some(t.rope.to_string())
                        } else {
                            None
                        },
                    })
                    .collect()
            } else {
                Vec::new()
            },
        }
    }
}

fn strip_verbatim(p: &Path) -> String {
    let raw = p.to_string_lossy().to_string();
    raw.strip_prefix("\\\\?\\").unwrap_or(&raw).to_string()
}

fn normalized_path_eq(a: &str, b: &str) -> bool {
    #[cfg(windows)]
    {
        a.eq_ignore_ascii_case(b)
    }
    #[cfg(not(windows))]
    {
        a == b
    }
}

fn sync_windows_diagnostics(ui: &MainWindow) {
    let s = win_integration::get_summary();
    ui.set_win_supported(s.supported);
    ui.set_win_edition(SharedString::from(s.edition));
    ui.set_win_owner(SharedString::from(s.owner_kind.unwrap_or_else(|| "None".to_string())));
    ui.set_win_app_registered(s.app_registered);
    ui.set_win_context_menu(s.context_menu_registered);
    ui.set_win_new_txt(s.new_text_doc_registered);
    ui.set_win_ext_count(s.registered_extensions_count as i32);
    ui.set_win_ext_total(s.total_extensions as i32);
    ui.set_win_ext_list(SharedString::from(win_integration::supported_extensions_list()));
}

fn sync_language_options(ui: &MainWindow, st: &AppState) {
    let q = st.lang_filter.trim().to_ascii_lowercase();
    let active_id = st.active().language_id;
    let opts: Vec<LangOptionData> = LANGUAGES
        .iter()
        .filter(|spec| {
            q.is_empty()
                || spec.label.to_ascii_lowercase().contains(&q)
                || spec.id.to_ascii_lowercase().contains(&q)
        })
        .map(|spec| LangOptionData {
            id: SharedString::from(spec.id),
            label: SharedString::from(spec.label),
            active: spec.id == active_id,
        })
        .collect();
    ui.set_language_options(ModelRc::from(Rc::new(VecModel::from(opts))));
}

fn sync_ui(ui: &MainWindow, st: &AppState) {
    let tab = st.active();
    let total_lines = tab.rope.len_lines().max(1);
    let (cursor_line, cursor_col) = tab.cursor_line_col();
    let spec = tab.language();
    let (sel_s, sel_e) = tab.selection_range();

    ui.set_window_title(SharedString::from(format!(
        "{}{} — Rustpad",
        if tab.is_dirty { "● " } else { "" },
        tab.title
    )));

    let tab_items: Vec<TabItemData> = st
        .tabs
        .iter()
        .enumerate()
        .map(|(i, t)| TabItemData {
            title: SharedString::from(t.title.as_str()),
            dirty: t.is_dirty,
            active: i == st.active_index,
            read_only: t.read_only,
        })
        .collect();
    ui.set_tabs(ModelRc::from(Rc::new(VecModel::from(tab_items))));

    let recent_items: Vec<RecentItemData> = st
        .recent_files
        .iter()
        .map(|p| {
            let title = Path::new(p)
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or(p.as_str());
            RecentItemData {
                title: SharedString::from(title),
                path: SharedString::from(p.as_str()),
            }
        })
        .collect();
    ui.set_recent_files(ModelRc::from(Rc::new(VecModel::from(recent_items))));

    let lines_view = tab.render_viewport(
        &st.syntax_set,
        &st.theme_set,
        st.scroll_top_line,
        st.visible_rows,
    );
    let line_rows: Vec<LineRowData> = lines_view
        .into_iter()
        .map(|row| {
            let spans: Vec<SpanData> = row
                .spans
                .into_iter()
                .map(|sp| SpanData {
                    text: SharedString::from(sp.text),
                    fg: Color::from_rgb_u8(sp.r, sp.g, sp.b),
                })
                .collect();
            LineRowData {
                line_number: row.line_number as i32,
                is_current: row.is_current,
                has_cursor: row.has_cursor,
                cursor_prefix: SharedString::from(row.cursor_prefix),
                has_selection: row.has_selection,
                sel_start_prefix: SharedString::from(row.sel_start_prefix),
                sel_end_prefix: SharedString::from(row.sel_end_prefix),
                spans: ModelRc::from(Rc::new(VecModel::from(spans))),
            }
        })
        .collect();
    ui.set_visible_lines(ModelRc::from(Rc::new(VecModel::from(line_rows))));

    if tab.language_id == "markdown" && tab.markdown_preview {
        let blocks: Vec<MarkdownBlockData> = parse_markdown_blocks(&tab.rope.to_string())
            .into_iter()
            .map(|b| MarkdownBlockData {
                kind: SharedString::from(match b.kind {
                    MdBlockKind::Heading1 => "h1",
                    MdBlockKind::Heading2 => "h2",
                    MdBlockKind::Heading3 => "h3",
                    MdBlockKind::Paragraph => "p",
                    MdBlockKind::ListItem => "li",
                    MdBlockKind::Quote => "quote",
                    MdBlockKind::CodeBlock => "code",
                    MdBlockKind::Rule => "rule",
                }),
                text: SharedString::from(b.text),
                meta: SharedString::from(b.meta),
            })
            .collect();
        ui.set_markdown_blocks(ModelRc::from(Rc::new(VecModel::from(blocks))));
    } else {
        ui.set_markdown_blocks(ModelRc::from(Rc::new(VecModel::<MarkdownBlockData>::default())));
    }

    sync_language_options(ui, st);

    ui.set_total_lines(total_lines as i32);
    ui.set_scroll_top_line(st.scroll_top_line as i32);
    ui.set_cursor_line(cursor_line as i32);
    ui.set_cursor_col(cursor_col as i32);
    ui.set_char_count(tab.rope.len_chars() as i32);
    ui.set_word_count(count_words(&tab.rope) as i32);
    ui.set_selected_chars(sel_e.saturating_sub(sel_s) as i32);
    ui.set_has_file_path(tab.file_path.is_some());

    ui.set_editor_font_family(SharedString::from(st.font_family.as_str()));
    ui.set_editor_font_size(st.font_size as i32);
    ui.set_line_height_pct(st.line_height_pct as i32);
    ui.set_zoom_percent(st.zoom_percent);
    ui.set_show_line_numbers(tab.line_numbers);
    ui.set_line_numbers_policy(SharedString::from(st.line_numbers_policy.as_str()));
    ui.set_word_wrap(st.word_wrap);
    ui.set_tab_size(st.tab_size as i32);
    ui.set_indent_with_spaces(st.indent_with_spaces);
    ui.set_show_status_bar(st.show_status_bar);
    ui.set_show_markdown_toolbar(st.show_markdown_toolbar);
    ui.set_startup_behavior(SharedString::from(st.startup_behavior.as_str()));
    ui.set_default_encoding_label(SharedString::from(st.default_encoding.label()));
    ui.set_default_line_ending_label(SharedString::from(eol_settings_label(st.default_line_ending)));
    ui.set_recovery_enabled(st.recovery_enabled);

    ui.set_is_markdown_tab(tab.language_id == "markdown");
    ui.set_markdown_preview_mode(tab.language_id == "markdown" && tab.markdown_preview);
    ui.set_ambiguous_encoding_banner(tab.ambiguous_encoding);
    ui.set_mixed_line_endings(tab.mixed_line_endings);
    ui.set_read_only(tab.read_only);
    ui.set_language_label(SharedString::from(spec.label));
    ui.set_encoding_label(SharedString::from(tab.encoding.label()));
    ui.set_line_ending_label(SharedString::from(tab.line_ending.short()));
}

fn show_toast(ui: &MainWindow, msg: impl Into<String>, error: bool) {
    ui.set_toast_text(SharedString::from(msg.into()));
    ui.set_toast_error(error);
}

fn open_path_into_state(ui: &MainWindow, st: &mut AppState, path: &Path) {
    match read_file_bounded(path) {
        Ok((bytes, _mtime, read_only, canonical)) => {
            let clean = strip_verbatim(&canonical);
            st.push_recent(&clean);
            if let Some(existing_idx) = st
                .tabs
                .iter()
                .position(|t| t.file_path.as_deref().map(|p| normalized_path_eq(p, &clean)).unwrap_or(false))
            {
                st.active_index = existing_idx;
                st.scroll_top_line = 0;
                st.ensure_cursor_visible();
                return;
            }
            let decoded = decode_bytes(&bytes);
            let spec = detect_language(&clean);
            let title = canonical
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("Untitled.txt")
                .to_string();
            let saved_hash = sha256_hex(decoded.text_lf.as_bytes());

            let reuse_blank = st.tabs.len() == 1
                && st.tabs[0].file_path.is_none()
                && !st.tabs[0].is_dirty
                && st.tabs[0].rope.len_chars() == 0;

            let mut doc = DocumentTab::new_untitled(1);
            doc.title = title;
            doc.file_path = Some(clean);
            doc.rope = Rope::from_str(&decoded.text_lf);
            doc.encoding = decoded.encoding;
            doc.line_ending = decoded.line_ending;
            doc.ambiguous_encoding = decoded.ambiguous;
            doc.mixed_line_endings = decoded.mixed_line_endings;
            doc.language_id = spec.id;
            doc.line_numbers = effective_line_numbers(&st.line_numbers_policy, &doc);
            doc.read_only = read_only;
            doc.saved_content_hash = saved_hash;

            if reuse_blank {
                st.tabs[0] = doc;
                st.active_index = 0;
            } else {
                st.tabs.push(doc);
                st.active_index = st.tabs.len() - 1;
            }
            st.scroll_top_line = 0;
        }
        Err(err) => show_toast(ui, err, true),
    }
}

fn save_tab_at(ui: &MainWindow, st: &mut AppState, index: usize, force_dialog: bool) -> bool {
    if index >= st.tabs.len() {
        return false;
    }
    let target_path: Option<PathBuf> = if !force_dialog {
        st.tabs[index].file_path.as_ref().map(PathBuf::from)
    } else {
        None
    };

    let chosen = match target_path {
        Some(p) => Some(p),
        None => FileDialog::new()
            .set_title("Save As")
            .set_file_name(&st.tabs[index].title)
            .save_file(),
    };

    let Some(path) = chosen else {
        return false;
    };

    let policy = st.line_numbers_policy.clone();
    let tab = &mut st.tabs[index];
    let text_lf = tab.rope.to_string();
    let bytes = encode_text(&text_lf, tab.encoding, tab.line_ending);
    match save_file_atomic(&path, &bytes) {
        Ok((_, written)) => {
            let clean = strip_verbatim(&path);
            let title = path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or("Untitled.txt")
                .to_string();
            let spec = detect_language(&clean);
            tab.title = title;
            tab.file_path = Some(clean.clone());
            tab.language_id = spec.id;
            tab.line_numbers = effective_line_numbers(&policy, tab);
            tab.read_only = false;
            tab.is_dirty = false;
            tab.ambiguous_encoding = false;
            tab.mixed_line_endings = false;
            tab.saved_content_hash = sha256_hex(text_lf.as_bytes());
            st.push_recent(&clean);
            show_toast(ui, format!("Saved cleanly ({written} bytes)."), false);
            true
        }
        Err(err) => {
            show_toast(ui, err, true);
            false
        }
    }
}

fn force_close_single_tab(st: &mut AppState, i: usize) {
    if i >= st.tabs.len() {
        return;
    }
    if st.tabs.len() == 1 {
        st.untitled_counter += 1;
        let n = st.untitled_counter;
        st.tabs[0] = new_doc_with_defaults(n, st.default_encoding, st.default_line_ending, &st.line_numbers_policy);
        st.active_index = 0;
        st.scroll_top_line = 0;
    } else {
        st.tabs.remove(i);
        if st.active_index >= st.tabs.len() {
            st.active_index = st.tabs.len() - 1;
        }
    }
}

fn execute_pending_close(ui: &MainWindow, st: &mut AppState, save_first: bool) {
    let Some(action) = st.pending_close.take() else {
        return;
    };
    ui.set_confirm_close_open(false);

    match action {
        PendingCloseAction::SingleTab(i) => {
            if save_first && !save_tab_at(ui, st, i, false) {
                return;
            }
            force_close_single_tab(st, i);
        }
        PendingCloseAction::CloseAll => {
            if save_first {
                let len = st.tabs.len();
                for i in 0..len {
                    if st.tabs[i].is_dirty && !save_tab_at(ui, st, i, false) {
                        return;
                    }
                }
            }
            st.tabs.clear();
            st.untitled_counter += 1;
            let n = st.untitled_counter;
            st.tabs.push(new_doc_with_defaults(n, st.default_encoding, st.default_line_ending, &st.line_numbers_policy));
            st.active_index = 0;
            st.scroll_top_line = 0;
        }
        PendingCloseAction::CloseOthers(keep) => {
            if keep >= st.tabs.len() {
                return;
            }
            if save_first {
                for i in 0..st.tabs.len() {
                    if i != keep && st.tabs[i].is_dirty && !save_tab_at(ui, st, i, false) {
                        return;
                    }
                }
            }
            let kept = st.tabs.remove(keep);
            st.tabs.clear();
            st.tabs.push(kept);
            st.active_index = 0;
            st.scroll_top_line = 0;
        }
        PendingCloseAction::CloseRight(keep) => {
            if keep + 1 >= st.tabs.len() {
                return;
            }
            if save_first {
                for i in (keep + 1)..st.tabs.len() {
                    if st.tabs[i].is_dirty && !save_tab_at(ui, st, i, false) {
                        return;
                    }
                }
            }
            st.tabs.truncate(keep + 1);
            st.active_index = min(st.active_index, keep);
        }
    }
}

fn prompt_close_action(ui: &MainWindow, st: &mut AppState, action: PendingCloseAction) {
    let dirty_title: Option<(String, String)> = match action {
        PendingCloseAction::SingleTab(i) => st.tabs.get(i).filter(|t| t.is_dirty).map(|t| {
            (
                format!("Do you want to save changes to \"{}\"?", t.title),
                "Your changes will be lost if you close this tab without saving.".to_string(),
            )
        }),
        PendingCloseAction::CloseAll => {
            let count = st.tabs.iter().filter(|t| t.is_dirty).count();
            if count > 0 {
                Some((
                    format!("Save changes to {count} unsaved tab(s)?"),
                    "Closing all tabs will discard unsaved edits unless you save them first.".to_string(),
                ))
            } else {
                None
            }
        }
        PendingCloseAction::CloseOthers(keep) => {
            let count = st.tabs.iter().enumerate().filter(|(i, t)| *i != keep && t.is_dirty).count();
            if count > 0 {
                Some((
                    format!("Save changes to {count} other tab(s)?"),
                    "Unsaved edits in the other tabs will be lost if you don't save them.".to_string(),
                ))
            } else {
                None
            }
        }
        PendingCloseAction::CloseRight(keep) => {
            let count = st.tabs.iter().enumerate().filter(|(i, t)| *i > keep && t.is_dirty).count();
            if count > 0 {
                Some((
                    format!("Save changes to {count} tab(s) to the right?"),
                    "Unsaved edits in those tabs will be lost if you don't save them.".to_string(),
                ))
            } else {
                None
            }
        }
    };

    if let Some((title, subtitle)) = dirty_title {
        st.pending_close = Some(action);
        ui.set_confirm_close_title(SharedString::from(title));
        ui.set_confirm_close_subtitle(SharedString::from(subtitle));
        ui.set_confirm_close_open(true);
    } else {
        st.pending_close = Some(action);
        execute_pending_close(ui, st, false);
    }
}

fn refresh_find_matches(ui: &MainWindow, st: &mut AppState) {
    if st.find_opts.query.is_empty() {
        st.find_matches.clear();
        st.find_cursor = 0;
        ui.set_find_status(SharedString::from(""));
        return;
    }
    match find_all_in_rope(&st.active().rope, &st.find_opts, 5000) {
        Ok((matches, truncated)) => {
            let count = matches.len();
            st.find_matches = matches;
            if count == 0 {
                st.find_cursor = 0;
                ui.set_find_status(SharedString::from("No matches"));
            } else {
                st.find_cursor = min(st.find_cursor, count - 1);
                let (s_char, e_char) = {
                    let m = &st.find_matches[st.find_cursor];
                    (m.start_char, m.end_char)
                };
                st.active_mut().set_selection(s_char, e_char);
                st.ensure_cursor_visible();
                ui.set_find_status(SharedString::from(format!(
                    "{}/{}{}",
                    st.find_cursor + 1,
                    count,
                    if truncated { "+" } else { "" }
                )));
            }
        }
        Err(err) => {
            st.find_matches.clear();
            ui.set_find_status(SharedString::from(err));
        }
    }
}

fn handle_unicode_hex_toggle(tab: &mut DocumentTab) -> bool {
    let pos = tab.head_char;
    if pos == 0 {
        return false;
    }
    let lookback = min(6, pos);
    let prefix = tab.rope.slice((pos - lookback)..pos).to_string();
    let hex_len = prefix
        .chars()
        .rev()
        .take_while(|c| c.is_ascii_hexdigit())
        .count();
    if hex_len >= 2 && hex_len <= 6 {
        let hex_str: String = prefix.chars().skip(prefix.chars().count() - hex_len).collect();
        if let Ok(code) = u32::from_str_radix(&hex_str, 16) {
            if let Some(ch) = char::from_u32(code) {
                if !ch.is_control() || ch == '\t' {
                    let start = pos - hex_len;
                    tab.replace_char_range(start, pos, &ch.to_string());
                    return true;
                }
            }
        }
    }
    let prev_ch = tab.rope.char(pos - 1);
    let hex = format!("{:04X}", prev_ch as u32);
    tab.replace_char_range(pos - 1, pos, &hex);
    true
}

fn handle_match_bracket(tab: &mut DocumentTab) -> bool {
    let len = tab.rope.len_chars();
    if len == 0 {
        return false;
    }
    let pos = tab.head_char.min(len);
    let (idx, ch) = if pos < len && "()[]{}".contains(tab.rope.char(pos)) {
        (pos, tab.rope.char(pos))
    } else if pos > 0 && "()[]{}".contains(tab.rope.char(pos - 1)) {
        (pos - 1, tab.rope.char(pos - 1))
    } else {
        return false;
    };

    let (open, close, forward) = match ch {
        '(' => ('(', ')', true),
        '[' => ('[', ']', true),
        '{' => ('{', '}', true),
        ')' => ('(', ')', false),
        ']' => ('[', ']', false),
        '}' => ('{', '}', false),
        _ => return false,
    };

    let mut depth = 0i32;
    if forward {
        for i in idx..len {
            let c = tab.rope.char(i);
            if c == open {
                depth += 1;
            } else if c == close {
                depth -= 1;
                if depth == 0 {
                    tab.anchor_char = i;
                    tab.head_char = i;
                    return true;
                }
            }
        }
    } else {
        for i in (0..=idx).rev() {
            let c = tab.rope.char(i);
            if c == close {
                depth += 1;
            } else if c == open {
                depth -= 1;
                if depth == 0 {
                    tab.anchor_char = i;
                    tab.head_char = i;
                    return true;
                }
            }
        }
    }
    false
}

fn main() -> Result<(), slint::PlatformError> {
    if let Some(code) = win_integration::handle_cli_flags() {
        std::process::exit(code);
    }

    let cli_args: Vec<String> = std::env::args().skip(1).collect();
    if single_instance::try_forward_to_running_instance(&cli_args) {
        return Ok(());
    }

    let ui = MainWindow::new()?;
    let state = Rc::new(RefCell::new(AppState::new()));

    {
        let mut st = state.borrow_mut();
        for arg in &cli_args {
            if !arg.starts_with('-') && !arg.trim().is_empty() {
                open_path_into_state(&ui, &mut st, Path::new(arg));
            }
        }
        sync_windows_diagnostics(&ui);
        sync_ui(&ui, &st);
    }

    let _instance_guard = {
        let ui_w = ui.as_weak();
        single_instance::start_listener(move |files| {
            let payload = serde_json::to_string(&files).unwrap_or_else(|_| "[]".to_string());
            let ui_w2 = ui_w.clone();
            let _ = slint::invoke_from_event_loop(move || {
                if let Some(ui) = ui_w2.upgrade() {
                    ui.window().set_minimized(false);
                    let _ = ui.window().show();
                    ui.invoke_process_external_files(SharedString::from(payload));
                }
            });
        })
    };

    // External file handoff
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_process_external_files(move |json_files| {
            let Some(ui) = ui_w.upgrade() else { return };
            let files: Vec<String> = serde_json::from_str(json_files.as_str()).unwrap_or_default();
            if files.is_empty() {
                return;
            }
            let mut st = st_r.borrow_mut();
            for p in files {
                open_path_into_state(&ui, &mut st, Path::new(&p));
            }
            sync_ui(&ui, &st);
        });
    }

    // Tabs & File Operations
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_new_tab(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.untitled_counter += 1;
            let idx = st.untitled_counter;
            let doc = new_doc_with_defaults(idx, st.default_encoding, st.default_line_ending, &st.line_numbers_policy);
            st.tabs.push(doc);
            st.active_index = st.tabs.len() - 1;
            st.scroll_top_line = 0;
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_open_file(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            if let Some(files) = FileDialog::new().set_title("Open in Rustpad").pick_files() {
                let mut st = st_r.borrow_mut();
                for path in files {
                    open_path_into_state(&ui, &mut st, &path);
                }
                sync_ui(&ui, &st);
            }
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_open_recent(move |p| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            open_path_into_state(&ui, &mut st, Path::new(p.as_str()));
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_clear_recent(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.recent_files.clear();
            show_toast(&ui, "Recent files list cleared.", false);
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_save_file(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let idx = st.active_index;
            save_tab_at(&ui, &mut st, idx, false);
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_save_file_as(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let idx = st.active_index;
            save_tab_at(&ui, &mut st, idx, true);
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_save_all_files(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let len = st.tabs.len();
            let mut saved_count = 0usize;
            for i in 0..len {
                if st.tabs[i].is_dirty && save_tab_at(&ui, &mut st, i, false) {
                    saved_count += 1;
                }
            }
            if saved_count > 0 {
                show_toast(&ui, format!("Saved {saved_count} tab(s)."), false);
            }
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_revert_file(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let Some(path) = st.active().file_path.clone() else { return };
            match read_file_bounded(Path::new(&path)) {
                Ok((bytes, _, read_only, _)) => {
                    let decoded = decode_bytes(&bytes);
                    let tab = st.active_mut();
                    tab.rope = Rope::from_str(&decoded.text_lf);
                    tab.encoding = decoded.encoding;
                    tab.line_ending = decoded.line_ending;
                    tab.ambiguous_encoding = decoded.ambiguous;
                    tab.mixed_line_endings = decoded.mixed_line_endings;
                    tab.read_only = read_only;
                    tab.is_dirty = false;
                    tab.anchor_char = 0;
                    tab.head_char = 0;
                    tab.undo_stack.clear();
                    tab.redo_stack.clear();
                    st.scroll_top_line = 0;
                    show_toast(&ui, "Reverted to saved file on disk.", false);
                }
                Err(err) => show_toast(&ui, err, true),
            }
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_select_tab(move |idx| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let i = idx.max(0) as usize;
            if i < st.tabs.len() {
                st.active_index = i;
                st.scroll_top_line = 0;
                st.ensure_cursor_visible();
                sync_ui(&ui, &st);
            }
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_close_tab(move |idx| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let i = if idx < 0 { st.active_index } else { idx as usize };
            prompt_close_action(&ui, &mut st, PendingCloseAction::SingleTab(i));
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_close_other_tabs(move |idx| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let keep = idx.max(0) as usize;
            prompt_close_action(&ui, &mut st, PendingCloseAction::CloseOthers(keep));
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_close_tabs_right(move |idx| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let keep = idx.max(0) as usize;
            prompt_close_action(&ui, &mut st, PendingCloseAction::CloseRight(keep));
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_close_all_tabs(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            prompt_close_action(&ui, &mut st, PendingCloseAction::CloseAll);
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_duplicate_tab(move |idx| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let i = idx.max(0) as usize;
            if i < st.tabs.len() {
                st.untitled_counter += 1;
                let mut copy = new_doc_with_defaults(
                    st.untitled_counter,
                    st.tabs[i].encoding,
                    st.tabs[i].line_ending,
                    &st.line_numbers_policy,
                );
                copy.title = format!("{} (copy)", st.tabs[i].title);
                copy.rope = st.tabs[i].rope.clone();
                copy.language_id = st.tabs[i].language_id;
                copy.line_numbers = st.tabs[i].line_numbers;
                copy.is_dirty = true;
                st.tabs.insert(i + 1, copy);
                st.active_index = i + 1;
                sync_ui(&ui, &st);
            }
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_copy_tab_name(move |idx| {
            let Some(ui) = ui_w.upgrade() else { return };
            let st = st_r.borrow();
            let i = idx.max(0) as usize;
            if let Some(tab) = st.tabs.get(i) {
                if let Ok(mut cb) = Clipboard::new() {
                    let _ = cb.set_text(tab.title.clone());
                }
                show_toast(&ui, format!("Copied \"{}\".", tab.title), false);
            }
        });
    }

    // Dirty close confirmation modal handlers
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_confirm_save_and_close(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            execute_pending_close(&ui, &mut st, true);
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_confirm_discard_and_close(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            execute_pending_close(&ui, &mut st, false);
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_confirm_cancel_close(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            st_r.borrow_mut().pending_close = None;
            ui.set_confirm_close_open(false);
        });
    }

    // Language, Encoding, Line Ending, Zoom Popovers
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_filter_languages(move |q| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.lang_filter = q.to_string();
            sync_language_options(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_set_language(move |lang_id| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let spec = if lang_id.as_str() == "auto" {
                let name = st
                    .active()
                    .file_path
                    .clone()
                    .unwrap_or_else(|| st.active().title.clone());
                detect_language(&name)
            } else {
                find_language_by_id(lang_id.as_str())
            };
            let policy = st.line_numbers_policy.clone();
            let tab = st.active_mut();
            tab.language_id = spec.id;
            tab.line_numbers = effective_line_numbers(&policy, tab);
            if spec.id != "markdown" {
                tab.markdown_preview = false;
            }
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_set_encoding(move |enc_id| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let tab = st.active_mut();
            tab.encoding = parse_encoding_label(enc_id.as_str());
            tab.ambiguous_encoding = false;
            tab.is_dirty = true;
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_set_line_ending(move |eol| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let tab = st.active_mut();
            tab.line_ending = parse_eol_label(eol.as_str());
            tab.mixed_line_endings = false;
            tab.is_dirty = true;
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_set_zoom(move |pct| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.zoom_percent = pct.clamp(50, 250);
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_change_zoom(move |delta| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.zoom_percent = (st.zoom_percent + delta).clamp(50, 250);
            sync_ui(&ui, &st);
        });
    }

    // View & Settings Preferences
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_toggle_line_numbers(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.line_numbers_policy = match st.line_numbers_policy.as_str() {
                "auto" => "on".to_string(),
                "on" => "off".to_string(),
                _ => "auto".to_string(),
            };
            st.apply_line_numbers_policy();
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_set_line_numbers_policy(move |p| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.line_numbers_policy = p.to_string();
            st.apply_line_numbers_policy();
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_toggle_word_wrap(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.word_wrap = !st.word_wrap;
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_set_word_wrap(move |v| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.word_wrap = v;
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_set_font_family(move |f| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.font_family = f.to_string();
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_set_font_size(move |sz| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.font_size = sz.clamp(10, 28) as u16;
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_set_line_height_pct(move |pct| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.line_height_pct = pct.clamp(125, 200) as u16;
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_set_tab_size(move |sz| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.tab_size = match sz {
                2 | 8 => sz as u8,
                _ => 4,
            };
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_set_indent_with_spaces(move |v| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.indent_with_spaces = v;
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_set_show_status_bar(move |v| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.show_status_bar = v;
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_set_show_markdown_toolbar(move |v| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.show_markdown_toolbar = v;
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_set_startup_behavior(move |b| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.startup_behavior = b.to_string();
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_set_default_encoding(move |label| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.default_encoding = parse_encoding_label(label.as_str());
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_set_default_line_ending(move |label| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.default_line_ending = parse_eol_label(label.as_str());
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_set_recovery_enabled(move |v| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.recovery_enabled = v;
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_reset_preferences(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let def = SavedSession::default();
            st.font_family = def.font_family;
            st.font_size = def.font_size;
            st.line_height_pct = def.line_height_pct;
            st.zoom_percent = 100;
            st.word_wrap = def.word_wrap;
            st.line_numbers_policy = def.line_numbers_policy;
            st.tab_size = def.tab_size;
            st.indent_with_spaces = def.indent_with_spaces;
            st.show_status_bar = def.show_status_bar;
            st.show_markdown_toolbar = def.show_markdown_toolbar;
            st.startup_behavior = def.startup_behavior;
            st.default_encoding = def.default_encoding;
            st.default_line_ending = def.default_line_ending;
            st.recovery_enabled = def.recovery_enabled;
            st.apply_line_numbers_policy();
            show_toast(&ui, "Preferences restored to defaults.", false);
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_clear_session_data(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            clear_saved_session();
            st.recent_files.clear();
            show_toast(&ui, "Saved session and recent files cleared.", false);
            sync_ui(&ui, &st);
        });
    }

    // Markdown Tools
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_toggle_markdown_preview(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let tab = st.active_mut();
            if tab.language_id == "markdown" {
                tab.markdown_preview = !tab.markdown_preview;
            }
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_format_markdown(move |action| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let tab = st.active_mut();
            match action.as_str() {
                "bold" => tab.wrap_selection_markdown("**", "**"),
                "italic" => tab.wrap_selection_markdown("*", "*"),
                "code" => tab.wrap_selection_markdown("`", "`"),
                "h1" => {
                    tab.move_home(false);
                    tab.insert_str("# ");
                }
                "list" => {
                    tab.move_home(false);
                    tab.insert_str("- ");
                }
                "link" => tab.wrap_selection_markdown("[", "](https://example.com)"),
                _ => {}
            }
            sync_ui(&ui, &st);
        });
    }

    // Editor Scrolling & Clicking
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_editor_scroll_lines(move |delta| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let max_top = st.active().rope.len_lines().saturating_sub(1);
            if delta < 0 {
                st.scroll_top_line = st.scroll_top_line.saturating_sub(delta.unsigned_abs() as usize);
            } else {
                st.scroll_top_line = min(st.scroll_top_line + (delta as usize), max_top);
            }
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_editor_click_at(move |rel_row, approx_col| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let row_offset = rel_row.max(0.0).floor() as usize;
            let one_based_line = st.scroll_top_line + row_offset + 1;
            let col = approx_col.max(0.0).round() as usize;
            st.active_mut().set_cursor_line_col(one_based_line, col, false);
            sync_ui(&ui, &st);
        });
    }

    // Edit Menu & Clipboard Actions
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_undo_edit(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.active_mut().undo();
            st.ensure_cursor_visible();
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_redo_edit(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.active_mut().redo();
            st.ensure_cursor_visible();
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_cut_edit(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let sel = st.active().selected_text();
            if !sel.is_empty() {
                if let Ok(mut cb) = Clipboard::new() {
                    let _ = cb.set_text(sel);
                }
                st.active_mut().backspace();
                st.ensure_cursor_visible();
                sync_ui(&ui, &st);
            }
        });
    }
    {
        let st_r = Rc::clone(&state);
        ui.on_copy_edit(move || {
            let st = st_r.borrow();
            let sel = st.active().selected_text();
            if !sel.is_empty() {
                if let Ok(mut cb) = Clipboard::new() {
                    let _ = cb.set_text(sel);
                }
            }
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_paste_edit(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            if let Ok(mut cb) = Clipboard::new() {
                if let Ok(clip) = cb.get_text() {
                    let mut st = st_r.borrow_mut();
                    let normalized = encoding::normalize_to_lf(&clip);
                    st.active_mut().insert_str(&normalized);
                    st.ensure_cursor_visible();
                    sync_ui(&ui, &st);
                }
            }
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_delete_edit(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.active_mut().delete_forward();
            st.ensure_cursor_visible();
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_select_all_edit(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.active_mut().select_all();
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_insert_timestamp(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.active_mut().insert_str(&format_now_timestamp());
            st.ensure_cursor_visible();
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_match_bracket(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            if handle_match_bracket(st.active_mut()) {
                st.ensure_cursor_visible();
                sync_ui(&ui, &st);
            }
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_unicode_hex_toggle(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            if handle_unicode_hex_toggle(st.active_mut()) {
                st.ensure_cursor_visible();
                sync_ui(&ui, &st);
            }
        });
    }

    // Keyboard Editing & Shortcuts
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_editor_key_pressed(move |kind, text, ctrl, shift, alt| {
            let Some(ui) = ui_w.upgrade() else { return false };
            let mut st = st_r.borrow_mut();
            let lower = text.to_ascii_lowercase();

            if ctrl && !alt {
                match lower.as_str() {
                    "n" => {
                        st.untitled_counter += 1;
                        let n = st.untitled_counter;
                        let doc = new_doc_with_defaults(n, st.default_encoding, st.default_line_ending, &st.line_numbers_policy);
                        st.tabs.push(doc);
                        st.active_index = st.tabs.len() - 1;
                        st.scroll_top_line = 0;
                        sync_ui(&ui, &st);
                        return true;
                    }
                    "o" => {
                        drop(st);
                        ui.invoke_open_file();
                        return true;
                    }
                    "s" => {
                        let idx = st.active_index;
                        save_tab_at(&ui, &mut st, idx, shift);
                        sync_ui(&ui, &st);
                        return true;
                    }
                    "w" => {
                        drop(st);
                        ui.invoke_close_tab(-1);
                        return true;
                    }
                    "f" => {
                        drop(st);
                        ui.invoke_open_find(false);
                        return true;
                    }
                    "h" => {
                        drop(st);
                        ui.invoke_open_find(true);
                        return true;
                    }
                    "g" => {
                        drop(st);
                        ui.invoke_open_goto();
                        return true;
                    }
                    "," => {
                        drop(st);
                        ui.invoke_open_settings();
                        return true;
                    }
                    "}" | "]" => {
                        if handle_match_bracket(st.active_mut()) {
                            st.ensure_cursor_visible();
                            sync_ui(&ui, &st);
                        }
                        return true;
                    }
                    "a" => {
                        st.active_mut().select_all();
                        sync_ui(&ui, &st);
                        return true;
                    }
                    "c" => {
                        let sel = st.active().selected_text();
                        if !sel.is_empty() {
                            if let Ok(mut cb) = Clipboard::new() {
                                let _ = cb.set_text(sel);
                            }
                        }
                        return true;
                    }
                    "x" => {
                        let sel = st.active().selected_text();
                        if !sel.is_empty() {
                            if let Ok(mut cb) = Clipboard::new() {
                                let _ = cb.set_text(sel);
                            }
                            st.active_mut().backspace();
                            st.ensure_cursor_visible();
                            sync_ui(&ui, &st);
                        }
                        return true;
                    }
                    "v" => {
                        if let Ok(mut cb) = Clipboard::new() {
                            if let Ok(clip) = cb.get_text() {
                                let normalized = encoding::normalize_to_lf(&clip);
                                st.active_mut().insert_str(&normalized);
                                st.ensure_cursor_visible();
                                sync_ui(&ui, &st);
                            }
                        }
                        return true;
                    }
                    "z" => {
                        if shift {
                            st.active_mut().redo();
                        } else {
                            st.active_mut().undo();
                        }
                        st.ensure_cursor_visible();
                        sync_ui(&ui, &st);
                        return true;
                    }
                    "y" => {
                        st.active_mut().redo();
                        st.ensure_cursor_visible();
                        sync_ui(&ui, &st);
                        return true;
                    }
                    "+" | "=" => {
                        st.zoom_percent = (st.zoom_percent + 10).clamp(50, 250);
                        sync_ui(&ui, &st);
                        return true;
                    }
                    "-" => {
                        st.zoom_percent = (st.zoom_percent - 10).clamp(50, 250);
                        sync_ui(&ui, &st);
                        return true;
                    }
                    "0" => {
                        st.zoom_percent = 100;
                        sync_ui(&ui, &st);
                        return true;
                    }
                    _ => {}
                }
                if kind.as_str() == "tab" {
                    let count = st.tabs.len();
                    if count > 1 {
                        st.active_index = if shift {
                            (st.active_index + count - 1) % count
                        } else {
                            (st.active_index + 1) % count
                        };
                        st.scroll_top_line = 0;
                        st.ensure_cursor_visible();
                        sync_ui(&ui, &st);
                    }
                    return true;
                }
                return false;
            }

            if ctrl && alt && lower == "s" {
                drop(st);
                ui.invoke_save_all_files();
                return true;
            }

            if alt && !ctrl {
                match lower.as_str() {
                    "z" => {
                        st.word_wrap = !st.word_wrap;
                        sync_ui(&ui, &st);
                        return true;
                    }
                    "x" => {
                        if handle_unicode_hex_toggle(st.active_mut()) {
                            st.ensure_cursor_visible();
                            sync_ui(&ui, &st);
                        }
                        return true;
                    }
                    _ => return false,
                }
            }

            match kind.as_str() {
                "backspace" => st.active_mut().backspace(),
                "delete" => st.active_mut().delete_forward(),
                "return" => st.active_mut().insert_str("\n"),
                "tab" => {
                    let indent = if st.indent_with_spaces {
                        " ".repeat(st.tab_size as usize)
                    } else {
                        "\t".to_string()
                    };
                    st.active_mut().insert_str(&indent);
                }
                "left" => st.active_mut().move_left(shift),
                "right" => st.active_mut().move_right(shift),
                "up" => st.active_mut().move_vertical(-1, shift),
                "down" => st.active_mut().move_vertical(1, shift),
                "home" => st.active_mut().move_home(shift),
                "end" => st.active_mut().move_end(shift),
                "pageup" => {
                    let step = st.visible_rows.saturating_sub(2) as isize;
                    st.active_mut().move_vertical(-step, shift);
                }
                "pagedown" => {
                    let step = st.visible_rows.saturating_sub(2) as isize;
                    st.active_mut().move_vertical(step, shift);
                }
                "escape" => return false,
                "char" => {
                    let s = text.as_str();
                    if s.is_empty() || s.chars().all(|c| c.is_control()) {
                        return false;
                    }
                    st.active_mut().insert_str(s);
                }
                _ => return false,
            }

            st.ensure_cursor_visible();
            sync_ui(&ui, &st);
            true
        });
    }

    // Find & Replace
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_open_find(move |with_replace| {
            let Some(ui) = ui_w.upgrade() else { return };
            ui.set_find_open(true);
            ui.set_replace_open(with_replace);
            let mut st = st_r.borrow_mut();
            let sel = st.active().selected_text();
            if !sel.is_empty() && !sel.contains('\n') {
                st.find_opts.query = sel.clone();
                ui.set_find_query(SharedString::from(sel));
                refresh_find_matches(&ui, &mut st);
                sync_ui(&ui, &st);
            }
        });
    }
    {
        let ui_w = ui.as_weak();
        ui.on_close_find(move || {
            if let Some(ui) = ui_w.upgrade() {
                ui.set_find_open(false);
            }
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_find_query_changed(move |q| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.find_opts.query = q.to_string();
            st.find_cursor = 0;
            refresh_find_matches(&ui, &mut st);
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_find_next(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            if st.find_matches.is_empty() {
                refresh_find_matches(&ui, &mut st);
            } else {
                st.find_cursor = (st.find_cursor + 1) % st.find_matches.len();
                let (s_char, e_char) = {
                    let m = &st.find_matches[st.find_cursor];
                    (m.start_char, m.end_char)
                };
                st.active_mut().set_selection(s_char, e_char);
                st.ensure_cursor_visible();
                ui.set_find_status(SharedString::from(format!(
                    "{}/{}",
                    st.find_cursor + 1,
                    st.find_matches.len()
                )));
            }
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_find_prev(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            if st.find_matches.is_empty() {
                refresh_find_matches(&ui, &mut st);
            } else {
                let count = st.find_matches.len();
                st.find_cursor = (st.find_cursor + count - 1) % count;
                let (s_char, e_char) = {
                    let m = &st.find_matches[st.find_cursor];
                    (m.start_char, m.end_char)
                };
                st.active_mut().set_selection(s_char, e_char);
                st.ensure_cursor_visible();
                ui.set_find_status(SharedString::from(format!("{}/{}", st.find_cursor + 1, count)));
            }
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_replace_one(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            if let Some(m) = st.find_matches.get(st.find_cursor).cloned() {
                let repl = ui.get_replace_query().to_string();
                st.active_mut().replace_char_range(m.start_char, m.end_char, &repl);
                refresh_find_matches(&ui, &mut st);
                sync_ui(&ui, &st);
            }
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_replace_all(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            if st.find_matches.is_empty() {
                return;
            }
            let repl = ui.get_replace_query().to_string();
            let matches = st.find_matches.clone();
            let tab = st.active_mut();
            for m in matches.iter().rev() {
                tab.replace_char_range(m.start_char, m.end_char, &repl);
            }
            refresh_find_matches(&ui, &mut st);
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_toggle_find_case(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.find_opts.match_case = !st.find_opts.match_case;
            ui.set_find_match_case(st.find_opts.match_case);
            refresh_find_matches(&ui, &mut st);
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_toggle_find_word(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.find_opts.whole_word = !st.find_opts.whole_word;
            ui.set_find_whole_word(st.find_opts.whole_word);
            refresh_find_matches(&ui, &mut st);
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_toggle_find_regex(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            st.find_opts.use_regex = !st.find_opts.use_regex;
            ui.set_find_regex(st.find_opts.use_regex);
            refresh_find_matches(&ui, &mut st);
            sync_ui(&ui, &st);
        });
    }

    // Go To Line
    {
        let ui_w = ui.as_weak();
        ui.on_open_goto(move || {
            if let Some(ui) = ui_w.upgrade() {
                ui.set_goto_open(true);
                ui.set_goto_input(SharedString::from(""));
            }
        });
    }
    {
        let ui_w = ui.as_weak();
        ui.on_close_goto(move || {
            if let Some(ui) = ui_w.upgrade() {
                ui.set_goto_open(false);
            }
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_submit_goto(move |val| {
            let Some(ui) = ui_w.upgrade() else { return };
            if let Ok(line_num) = val.trim().parse::<usize>() {
                let mut st = st_r.borrow_mut();
                st.active_mut().set_cursor_line_col(line_num.max(1), 0, false);
                st.ensure_cursor_visible();
                sync_ui(&ui, &st);
            }
            ui.set_goto_open(false);
        });
    }

    // Full-Page Settings & Windows Integration
    {
        let ui_w = ui.as_weak();
        ui.on_open_settings(move || {
            if let Some(ui) = ui_w.upgrade() {
                sync_windows_diagnostics(&ui);
                ui.set_active_menu(SharedString::from(""));
                ui.set_active_popover(SharedString::from(""));
                ui.set_tab_menu_open(false);
                ui.set_settings_open(true);
            }
        });
    }
    {
        let ui_w = ui.as_weak();
        ui.on_close_settings(move || {
            if let Some(ui) = ui_w.upgrade() {
                ui.set_settings_open(false);
            }
        });
    }
    {
        let ui_w = ui.as_weak();
        ui.on_refresh_windows_integration(move || {
            if let Some(ui) = ui_w.upgrade() {
                sync_windows_diagnostics(&ui);
            }
        });
    }
    {
        let ui_w = ui.as_weak();
        ui.on_open_windows_default_apps(move || {
            if let Err(err) = win_integration::open_default_apps() {
                if let Some(ui) = ui_w.upgrade() {
                    show_toast(&ui, err, true);
                }
            }
        });
    }
    {
        let ui_w = ui.as_weak();
        ui.on_repair_windows_integration(move |allow_portable_override| {
            let res = win_integration::repair(allow_portable_override);
            if let Some(ui) = ui_w.upgrade() {
                sync_windows_diagnostics(&ui);
                show_toast(&ui, res.message, !res.ok);
            }
        });
    }
    {
        let ui_w = ui.as_weak();
        ui.on_remove_windows_integration(move || {
            let res = win_integration::remove();
            if let Some(ui) = ui_w.upgrade() {
                sync_windows_diagnostics(&ui);
                show_toast(&ui, res.message, !res.ok);
            }
        });
    }
    {
        let ui_w = ui.as_weak();
        ui.on_dismiss_toast(move || {
            if let Some(ui) = ui_w.upgrade() {
                ui.set_toast_text(SharedString::from(""));
            }
        });
    }

    ui.run()?;
    save_session(&state.borrow().to_saved_session());
    Ok(())
}
