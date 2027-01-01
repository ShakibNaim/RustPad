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

use arboard::Clipboard;
use rfd::FileDialog;
use ropey::Rope;
use slint::{Color, ComponentHandle, ModelRc, SharedString, VecModel};
use syntect::highlighting::ThemeSet;
use syntect::parsing::SyntaxSet;

use crate::editor::DocumentTab;
use crate::encoding::{decode_bytes, encode_text};
use crate::file_io::{read_file_bounded, save_file_atomic, sha256_hex};
use crate::languages::{detect_language, find_language_by_id, next_language};
use crate::markdown::{parse_markdown_blocks, MdBlockKind};
use crate::search::{find_all_in_rope, SearchMatch, SearchOptions};
use crate::session::{load_session, save_session, SavedSession, SavedTabState};

slint::include_modules!();

struct AppState {
    tabs: Vec<DocumentTab>,
    active_index: usize,
    scroll_top_line: usize,
    visible_rows: usize,
    font_size: u16,
    word_wrap: bool,
    untitled_counter: usize,
    dirty_close_confirm: Option<usize>,
    syntax_set: SyntaxSet,
    theme_set: ThemeSet,
    find_opts: SearchOptions,
    find_matches: Vec<SearchMatch>,
    find_cursor: usize,
}

impl AppState {
    fn new() -> Self {
        let saved = load_session();
        let mut tabs = Vec::new();
        let mut untitled_counter = 0usize;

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
                        doc.line_numbers = t.line_numbers;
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
                doc.line_numbers = t.line_numbers;
                doc.doc_generation = t.doc_generation;
                doc.saved_content_hash = t.saved_content_hash.clone();
                doc.is_dirty = t.is_dirty;
                let pos = min(t.cursor_char, doc.rope.len_chars());
                doc.anchor_char = pos;
                doc.head_char = pos;
                tabs.push(doc);
            }
        }

        if tabs.is_empty() {
            untitled_counter = 1;
            tabs.push(DocumentTab::new_untitled(1));
        }

        let active_index = min(saved.active_tab_index, tabs.len().saturating_sub(1));

        Self {
            tabs,
            active_index,
            scroll_top_line: 0,
            visible_rows: 34,
            font_size: saved.font_size.clamp(10, 28),
            word_wrap: saved.word_wrap,
            untitled_counter,
            dirty_close_confirm: None,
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
            font_size: self.font_size,
            word_wrap: self.word_wrap,
            tabs: self
                .tabs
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
                .collect(),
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

fn read_windows_integration_summary() -> String {
    win_integration::get_summary().format_multiline()
}

fn sync_ui(ui: &MainWindow, st: &AppState) {
    let tab = st.active();
    let total_lines = tab.rope.len_lines().max(1);
    let (cursor_line, cursor_col) = tab.cursor_line_col();
    let spec = tab.language();

    ui.set_window_title(SharedString::from(format!(
        "{}{} — Rustpad Native",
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

    ui.set_total_lines(total_lines as i32);
    ui.set_scroll_top_line(st.scroll_top_line as i32);
    ui.set_cursor_line(cursor_line as i32);
    ui.set_cursor_col(cursor_col as i32);
    ui.set_char_count(tab.rope.len_chars() as i32);
    ui.set_editor_font_size(st.font_size as i32);
    ui.set_show_line_numbers(tab.line_numbers);
    ui.set_word_wrap(st.word_wrap);
    ui.set_is_markdown_tab(tab.language_id == "markdown");
    ui.set_markdown_preview_mode(tab.language_id == "markdown" && tab.markdown_preview);
    ui.set_ambiguous_encoding_banner(tab.ambiguous_encoding);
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
            doc.line_numbers = spec.default_line_numbers;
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
        Err(err) => {
            show_toast(ui, err, true);
        }
    }
}

fn save_active_tab(ui: &MainWindow, st: &mut AppState, force_dialog: bool) {
    let target_path: Option<PathBuf> = if !force_dialog {
        st.active().file_path.as_ref().map(PathBuf::from)
    } else {
        None
    };

    let chosen = match target_path {
        Some(p) => Some(p),
        None => FileDialog::new()
            .set_title("Save As")
            .set_file_name(&st.active().title)
            .save_file(),
    };

    let Some(path) = chosen else {
        return;
    };

    let tab = st.active_mut();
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
            if tab.language_id != spec.id {
                tab.line_numbers = spec.default_line_numbers;
            }
            tab.title = title;
            tab.file_path = Some(clean);
            tab.language_id = spec.id;
            tab.read_only = false;
            tab.is_dirty = false;
            tab.ambiguous_encoding = false;
            tab.saved_content_hash = sha256_hex(text_lf.as_bytes());
            show_toast(ui, format!("Saved cleanly ({written} bytes)."), false);
        }
        Err(err) => show_toast(ui, err, true),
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
    // Check 2..6 hex digits directly before cursor -> convert to Unicode scalar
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
    // Otherwise convert character immediately before cursor into uppercase hex
    let prev_ch = tab.rope.char(pos - 1);
    let hex = format!("{:04X}", prev_ch as u32);
    tab.replace_char_range(pos - 1, pos, &hex);
    true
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

    // Open any files passed via CLI arguments on launch
    {
        let mut st = state.borrow_mut();
        for arg in &cli_args {
            if !arg.starts_with('-') && !arg.trim().is_empty() {
                open_path_into_state(&ui, &mut st, Path::new(arg));
            }
        }
        sync_ui(&ui, &st);
    }

    // Listen for secondary Explorer launches and open forwarded files as tabs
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
            st.tabs.push(DocumentTab::new_untitled(idx));
            st.active_index = st.tabs.len() - 1;
            st.scroll_top_line = 0;
            st.dirty_close_confirm = None;
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_open_file(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            if let Some(files) = FileDialog::new().set_title("Open in Rustpad Native").pick_files() {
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
        ui.on_save_file(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            save_active_tab(&ui, &mut st, false);
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_save_file_as(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            save_active_tab(&ui, &mut st, true);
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
                st.dirty_close_confirm = None;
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
            let i = idx.max(0) as usize;
            if i >= st.tabs.len() {
                return;
            }
            if st.tabs[i].is_dirty && st.dirty_close_confirm != Some(i) {
                st.dirty_close_confirm = Some(i);
                show_toast(
                    &ui,
                    format!(
                        "\"{}\" has unsaved changes — click × again to discard, or Ctrl+S to save.",
                        st.tabs[i].title
                    ),
                    true,
                );
                return;
            }
            st.dirty_close_confirm = None;
            if st.tabs.len() == 1 {
                st.untitled_counter += 1;
                let n = st.untitled_counter;
                st.tabs[0] = DocumentTab::new_untitled(n);
                st.active_index = 0;
                st.scroll_top_line = 0;
            } else {
                st.tabs.remove(i);
                if st.active_index >= st.tabs.len() {
                    st.active_index = st.tabs.len() - 1;
                }
            }
            sync_ui(&ui, &st);
        });
    }

    // Language, Encoding, Line Ending, Line Numbers, Word Wrap, Markdown
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_cycle_language(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let next = next_language(st.active().language_id);
            let tab = st.active_mut();
            tab.language_id = next.id;
            tab.line_numbers = next.default_line_numbers;
            if next.id != "markdown" {
                tab.markdown_preview = false;
            }
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_cycle_encoding(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let tab = st.active_mut();
            tab.encoding = tab.encoding.next();
            tab.ambiguous_encoding = false;
            tab.is_dirty = true;
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_cycle_line_ending(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let tab = st.active_mut();
            tab.line_ending = tab.line_ending.next();
            tab.is_dirty = true;
            sync_ui(&ui, &st);
        });
    }
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_toggle_line_numbers(move || {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let next = !st.active().line_numbers;
            st.active_mut().line_numbers = next;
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

    // Keyboard Editing & Shortcuts
    {
        let ui_w = ui.as_weak();
        let st_r = Rc::clone(&state);
        ui.on_editor_key_pressed(move |kind, text, ctrl, shift, alt| {
            let Some(ui) = ui_w.upgrade() else { return false };
            let mut st = st_r.borrow_mut();
            st.dirty_close_confirm = None;
            let lower = text.to_ascii_lowercase();

            if ctrl && !alt {
                match lower.as_str() {
                    "n" => {
                        st.untitled_counter += 1;
                        let n = st.untitled_counter;
                        st.tabs.push(DocumentTab::new_untitled(n));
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
                        save_active_tab(&ui, &mut st, shift);
                        sync_ui(&ui, &st);
                        return true;
                    }
                    "w" => {
                        let idx = st.active_index as i32;
                        drop(st);
                        ui.invoke_close_tab(idx);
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
                        st.font_size = min(28, st.font_size + 1);
                        sync_ui(&ui, &st);
                        return true;
                    }
                    "-" => {
                        st.font_size = max(10, st.font_size.saturating_sub(1));
                        sync_ui(&ui, &st);
                        return true;
                    }
                    "0" => {
                        st.font_size = 14;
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
                "tab" => st.active_mut().insert_str("    "),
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

    // Clipboard / Undo callbacks for UI buttons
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

    // Settings & Windows Default Apps
    {
        let ui_w = ui.as_weak();
        ui.on_open_settings(move || {
            if let Some(ui) = ui_w.upgrade() {
                ui.set_win_status_summary(SharedString::from(read_windows_integration_summary()));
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
        let st_r = Rc::clone(&state);
        ui.on_change_font_size(move |delta| {
            let Some(ui) = ui_w.upgrade() else { return };
            let mut st = st_r.borrow_mut();
            let next = (st.font_size as i32 + delta).clamp(10, 28) as u16;
            st.font_size = next;
            sync_ui(&ui, &st);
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
        ui.on_repair_windows_integration(move || {
            let res = win_integration::repair(true);
            if let Some(ui) = ui_w.upgrade() {
                ui.set_win_status_summary(SharedString::from(read_windows_integration_summary()));
                show_toast(&ui, res.message, !res.ok);
            }
        });
    }
    {
        let ui_w = ui.as_weak();
        ui.on_remove_windows_integration(move || {
            let res = win_integration::remove();
            if let Some(ui) = ui_w.upgrade() {
                ui.set_win_status_summary(SharedString::from(read_windows_integration_summary()));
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
