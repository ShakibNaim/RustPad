use std::cmp::{max, min};

use ropey::Rope;
use syntect::easy::HighlightLines;
use syntect::highlighting::ThemeSet;
use syntect::parsing::SyntaxSet;

use crate::encoding::{EncodingId, LineEnding};
use crate::file_io::sha256_hex;
use crate::languages::{find_language_by_id, LanguageSpec};

const MAX_UNDO_STEPS: usize = 200;
const MAX_HIGHLIGHT_LINE_CHARS: usize = 8_000;

#[derive(Debug, Clone)]
pub struct EditUndoEntry {
    pub text: String,
    pub anchor_char: usize,
    pub head_char: usize,
}

#[derive(Debug, Clone)]
pub struct ColorSpan {
    pub text: String,
    pub r: u8,
    pub g: u8,
    pub b: u8,
}

#[derive(Debug, Clone)]
pub struct HighlightedLineView {
    pub line_number: usize,
    pub is_current: bool,
    pub has_cursor: bool,
    pub cursor_prefix: String,
    pub has_selection: bool,
    pub sel_start_prefix: String,
    pub sel_end_prefix: String,
    pub spans: Vec<ColorSpan>,
}

pub struct DocumentTab {
    pub title: String,
    pub file_path: Option<String>,
    pub rope: Rope,
    pub anchor_char: usize,
    pub head_char: usize,
    pub encoding: EncodingId,
    pub line_ending: LineEnding,
    pub ambiguous_encoding: bool,
    pub mixed_line_endings: bool,
    pub language_id: &'static str,
    pub line_numbers: bool,
    pub markdown_preview: bool,
    pub read_only: bool,
    pub is_dirty: bool,
    pub doc_generation: u64,
    pub saved_content_hash: String,
    pub undo_stack: Vec<EditUndoEntry>,
    pub redo_stack: Vec<EditUndoEntry>,
}

impl DocumentTab {
    pub fn new_untitled(index: usize) -> Self {
        let title = if index <= 1 {
            "Untitled.txt".to_string()
        } else {
            format!("Untitled {index}.txt")
        };
        Self {
            title,
            file_path: None,
            rope: Rope::new(),
            anchor_char: 0,
            head_char: 0,
            encoding: EncodingId::Utf8,
            line_ending: LineEnding::Crlf,
            ambiguous_encoding: false,
            mixed_line_endings: false,
            language_id: "plain_text",
            line_numbers: false,
            markdown_preview: false,
            read_only: false,
            is_dirty: false,
            doc_generation: 0,
            saved_content_hash: sha256_hex(b""),
            undo_stack: Vec::new(),
            redo_stack: Vec::new(),
        }
    }

    pub fn language(&self) -> &'static LanguageSpec {
        find_language_by_id(self.language_id)
    }

    pub fn selection_range(&self) -> (usize, usize) {
        (min(self.anchor_char, self.head_char), max(self.anchor_char, self.head_char))
    }

    pub fn has_selection(&self) -> bool {
        self.anchor_char != self.head_char
    }

    pub fn clamp_cursors(&mut self) {
        let len = self.rope.len_chars();
        self.anchor_char = min(self.anchor_char, len);
        self.head_char = min(self.head_char, len);
    }

    pub fn cursor_line_col(&self) -> (usize, usize) {
        let idx = min(self.head_char, self.rope.len_chars());
        let line = self.rope.char_to_line(idx);
        let line_start = self.rope.line_to_char(line);
        (line + 1, idx.saturating_sub(line_start) + 1)
    }

    fn push_undo(&mut self) {
        if self.undo_stack.len() >= MAX_UNDO_STEPS {
            self.undo_stack.remove(0);
        }
        self.undo_stack.push(EditUndoEntry {
            text: self.rope.to_string(),
            anchor_char: self.anchor_char,
            head_char: self.head_char,
        });
        self.redo_stack.clear();
    }

    fn mark_edited(&mut self) {
        self.is_dirty = true;
        self.doc_generation = self.doc_generation.saturating_add(1);
    }

    pub fn insert_str(&mut self, s: &str) {
        if self.read_only || s.is_empty() {
            return;
        }
        self.clamp_cursors();
        self.push_undo();
        let (start, end) = self.selection_range();
        if start < end {
            self.rope.remove(start..end);
        }
        self.rope.insert(start, s);
        let new_pos = start + s.chars().count();
        self.anchor_char = new_pos;
        self.head_char = new_pos;
        self.mark_edited();
    }

    pub fn replace_char_range(&mut self, start: usize, end: usize, replacement: &str) {
        if self.read_only {
            return;
        }
        let len = self.rope.len_chars();
        let s = min(start, len);
        let e = min(max(s, end), len);
        self.push_undo();
        if s < e {
            self.rope.remove(s..e);
        }
        self.rope.insert(s, replacement);
        let new_pos = s + replacement.chars().count();
        self.anchor_char = new_pos;
        self.head_char = new_pos;
        self.mark_edited();
    }

    pub fn backspace(&mut self) {
        if self.read_only {
            return;
        }
        self.clamp_cursors();
        let (start, end) = self.selection_range();
        if start < end {
            self.push_undo();
            self.rope.remove(start..end);
            self.anchor_char = start;
            self.head_char = start;
            self.mark_edited();
        } else if start > 0 {
            self.push_undo();
            self.rope.remove((start - 1)..start);
            self.anchor_char = start - 1;
            self.head_char = start - 1;
            self.mark_edited();
        }
    }

    pub fn delete_forward(&mut self) {
        if self.read_only {
            return;
        }
        self.clamp_cursors();
        let (start, end) = self.selection_range();
        let len = self.rope.len_chars();
        if start < end {
            self.push_undo();
            self.rope.remove(start..end);
            self.anchor_char = start;
            self.head_char = start;
            self.mark_edited();
        } else if start < len {
            self.push_undo();
            self.rope.remove(start..(start + 1));
            self.anchor_char = start;
            self.head_char = start;
            self.mark_edited();
        }
    }

    pub fn selected_text(&self) -> String {
        let (start, end) = self.selection_range();
        if start >= end {
            return String::new();
        }
        self.rope.slice(start..end).to_string()
    }

    pub fn select_all(&mut self) {
        self.anchor_char = 0;
        self.head_char = self.rope.len_chars();
    }

    pub fn set_selection(&mut self, anchor: usize, head: usize) {
        let len = self.rope.len_chars();
        self.anchor_char = min(anchor, len);
        self.head_char = min(head, len);
    }

    pub fn move_left(&mut self, select: bool) {
        self.clamp_cursors();
        let target = if !select && self.has_selection() {
            self.selection_range().0
        } else {
            self.head_char.saturating_sub(1)
        };
        self.head_char = target;
        if !select {
            self.anchor_char = target;
        }
    }

    pub fn move_right(&mut self, select: bool) {
        self.clamp_cursors();
        let len = self.rope.len_chars();
        let target = if !select && self.has_selection() {
            self.selection_range().1
        } else {
            min(self.head_char + 1, len)
        };
        self.head_char = target;
        if !select {
            self.anchor_char = target;
        }
    }

    pub fn move_home(&mut self, select: bool) {
        self.clamp_cursors();
        let line = self.rope.char_to_line(self.head_char);
        let line_start = self.rope.line_to_char(line);
        self.head_char = line_start;
        if !select {
            self.anchor_char = line_start;
        }
    }

    pub fn move_end(&mut self, select: bool) {
        self.clamp_cursors();
        let line = self.rope.char_to_line(self.head_char);
        let line_start = self.rope.line_to_char(line);
        let line_slice = self.rope.line(line);
        let mut chars = line_slice.len_chars();
        if chars > 0 && line_slice.char(chars - 1) == '\n' {
            chars -= 1;
        }
        let target = line_start + chars;
        self.head_char = target;
        if !select {
            self.anchor_char = target;
        }
    }

    pub fn move_vertical(&mut self, delta: isize, select: bool) {
        self.clamp_cursors();
        let line = self.rope.char_to_line(self.head_char);
        let line_start = self.rope.line_to_char(line);
        let col = self.head_char.saturating_sub(line_start);

        let total_lines = self.rope.len_lines().max(1);
        let target_line = if delta < 0 {
            line.saturating_sub(delta.unsigned_abs())
        } else {
            min(line + (delta as usize), total_lines - 1)
        };

        let target_start = self.rope.line_to_char(target_line);
        let target_slice = self.rope.line(target_line);
        let mut usable_chars = target_slice.len_chars();
        if usable_chars > 0 && target_slice.char(usable_chars - 1) == '\n' {
            usable_chars -= 1;
        }
        let target = target_start + min(col, usable_chars);
        self.head_char = target;
        if !select {
            self.anchor_char = target;
        }
    }

    pub fn set_cursor_line_col(&mut self, one_based_line: usize, approx_col: usize, select: bool) {
        let total = self.rope.len_lines().max(1);
        let line_idx = one_based_line.saturating_sub(1).min(total - 1);
        let line_start = self.rope.line_to_char(line_idx);
        let line_slice = self.rope.line(line_idx);
        let mut usable = line_slice.len_chars();
        if usable > 0 && line_slice.char(usable - 1) == '\n' {
            usable -= 1;
        }
        let target = line_start + min(approx_col, usable);
        self.head_char = target;
        if !select {
            self.anchor_char = target;
        }
    }

    pub fn undo(&mut self) -> bool {
        let Some(prev) = self.undo_stack.pop() else {
            return false;
        };
        self.redo_stack.push(EditUndoEntry {
            text: self.rope.to_string(),
            anchor_char: self.anchor_char,
            head_char: self.head_char,
        });
        self.rope = Rope::from_str(&prev.text);
        self.anchor_char = prev.anchor_char;
        self.head_char = prev.head_char;
        self.clamp_cursors();
        self.mark_edited();
        true
    }

    pub fn redo(&mut self) -> bool {
        let Some(next) = self.redo_stack.pop() else {
            return false;
        };
        self.undo_stack.push(EditUndoEntry {
            text: self.rope.to_string(),
            anchor_char: self.anchor_char,
            head_char: self.head_char,
        });
        self.rope = Rope::from_str(&next.text);
        self.anchor_char = next.anchor_char;
        self.head_char = next.head_char;
        self.clamp_cursors();
        self.mark_edited();
        true
    }

    pub fn wrap_selection_markdown(&mut self, prefix: &str, suffix: &str) {
        if self.read_only {
            return;
        }
        let (start, end) = self.selection_range();
        let selected = self.selected_text();
        let placeholder = if selected.is_empty() { "text" } else { selected.as_str() };
        let combined = format!("{prefix}{placeholder}{suffix}");
        self.replace_char_range(start, end, &combined);
        let prefix_chars = prefix.chars().count();
        let body_chars = placeholder.chars().count();
        self.anchor_char = start + prefix_chars;
        self.head_char = start + prefix_chars + body_chars;
    }

    /// Renders only the visible line window (`start_line..start_line+count`) using `syntect`,
    /// preserving crisp Graphite Mica Dark colors and pixel-exact prefix strings for Slint caret/selection sizing.
    pub fn render_viewport(
        &self,
        ps: &SyntaxSet,
        ts: &ThemeSet,
        start_line: usize,
        visible_count: usize,
    ) -> Vec<HighlightedLineView> {
        let total_lines = self.rope.len_lines().max(1);
        let first = min(start_line, total_lines - 1);
        let last = min(first + visible_count.max(1), total_lines);

        let syntax = crate::languages::resolve_syntect(ps, self.language());
        let theme = ts
            .themes
            .get("base16-ocean.dark")
            .or_else(|| ts.themes.values().next());

        let (cursor_line_one, _) = self.cursor_line_col();
        let cursor_line_idx = cursor_line_one - 1;
        let (sel_start, sel_end) = self.selection_range();

        // Warm up highlighter up to 32 lines before viewport for clean multi-line context without stalling
        let warmup_start = first.saturating_sub(32);
        let mut out = Vec::with_capacity(last - first);

        let mut highlighter = theme.map(|t| HighlightLines::new(syntax, t));
        if let Some(ref mut h) = highlighter {
            for idx in warmup_start..first {
                let s = self.rope.line(idx).to_string();
                if s.chars().count() <= MAX_HIGHLIGHT_LINE_CHARS {
                    let _ = h.highlight_line(&s, ps);
                }
            }
        }

        for idx in first..last {
            let line_slice = self.rope.line(idx);
            let line_start_char = self.rope.line_to_char(idx);
            let raw_with_nl = line_slice.to_string();
            let line_text = raw_with_nl.trim_end_matches('\n').to_string();
            let line_char_len = line_text.chars().count();

            let is_current = idx == cursor_line_idx;
            let cursor_prefix = if is_current {
                let rel = self.head_char.saturating_sub(line_start_char).min(line_char_len);
                line_text.chars().take(rel).collect()
            } else {
                String::new()
            };

            let line_end_char = line_start_char + line_char_len;
            let (has_selection, sel_start_prefix, sel_end_prefix) =
                if sel_start < sel_end && sel_end > line_start_char && sel_start <= line_end_char {
                    let local_s = sel_start.saturating_sub(line_start_char).min(line_char_len);
                    let local_e = sel_end.saturating_sub(line_start_char).min(line_char_len);
                    let eff_e = if sel_end > line_end_char && local_s == local_e {
                        line_char_len
                    } else {
                        local_e
                    };
                    (
                        local_s < eff_e || sel_end > line_end_char,
                        line_text.chars().take(local_s).collect(),
                        line_text.chars().take(eff_e).collect(),
                    )
                } else {
                    (false, String::new(), String::new())
                };

            let spans = if line_char_len == 0 {
                Vec::new()
            } else if line_char_len > MAX_HIGHLIGHT_LINE_CHARS {
                vec![ColorSpan {
                    text: line_text,
                    r: 240,
                    g: 240,
                    b: 242,
                }]
            } else if let Some(ref mut h) = highlighter {
                match h.highlight_line(&raw_with_nl, ps) {
                    Ok(ranges) => {
                        let mut v = Vec::with_capacity(ranges.len());
                        for (style, frag) in ranges {
                            let clean = frag.trim_end_matches('\n');
                            if clean.is_empty() {
                                continue;
                            }
                            let fg = style.foreground;
                            // Brighten overly dim comments slightly to match Graphite Mica contrast
                            let r = fg.r.max(115);
                            let g = fg.g.max(120);
                            let b = fg.b.max(128);
                            v.push(ColorSpan {
                                text: clean.to_string(),
                                r,
                                g,
                                b,
                            });
                        }
                        v
                    }
                    Err(_) => vec![ColorSpan {
                        text: line_text,
                        r: 240,
                        g: 240,
                        b: 242,
                    }],
                }
            } else {
                vec![ColorSpan {
                    text: line_text,
                    r: 240,
                    g: 240,
                    b: 242,
                }]
            };

            out.push(HighlightedLineView {
                line_number: idx + 1,
                is_current,
                has_cursor: is_current,
                cursor_prefix,
                has_selection,
                sel_start_prefix,
                sel_end_prefix,
                spans,
            });
        }

        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rope_insert_undo_redo_and_cursor() {
        let mut tab = DocumentTab::new_untitled(1);
        tab.insert_str("fn main() {\n    println!(\"hi\");\n}");
        assert!(tab.is_dirty);
        assert_eq!(tab.cursor_line_col(), (3, 2));
        assert!(tab.undo());
        assert_eq!(tab.rope.to_string(), "");
        assert!(tab.redo());
        assert!(tab.rope.to_string().contains("println!"));
    }
}
