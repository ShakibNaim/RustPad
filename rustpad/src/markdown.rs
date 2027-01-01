use pulldown_cmark::{Event, HeadingLevel, Options, Parser, Tag, TagEnd};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum MdBlockKind {
    Heading1,
    Heading2,
    Heading3,
    Paragraph,
    ListItem,
    Quote,
    CodeBlock,
    Rule,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MarkdownBlock {
    pub kind: MdBlockKind,
    pub text: String,
    pub meta: String,
}

/// Rejects unsafe schemes (`javascript:`, `data:`, `vbscript:`, control chars, or `//`).
pub fn is_safe_markdown_url(url: &str) -> bool {
    let trimmed = url.trim();
    if trimmed.is_empty() || trimmed.starts_with("//") {
        return false;
    }
    if trimmed.chars().any(|c| c.is_control()) {
        return false;
    }
    if let Some((scheme, _)) = trimmed.split_once(':') {
        let lower = scheme.to_ascii_lowercase();
        if trimmed.starts_with('#') || trimmed.starts_with('/') {
            return true;
        }
        return matches!(lower.as_str(), "http" | "https" | "mailto");
    }
    true
}

/// Parses Markdown safely into styled native blocks without generating or rendering HTML.
pub fn parse_markdown_blocks(input: &str) -> Vec<MarkdownBlock> {
    let mut opts = Options::empty();
    opts.insert(Options::ENABLE_STRIKETHROUGH);
    opts.insert(Options::ENABLE_TABLES);
    opts.insert(Options::ENABLE_TASKLISTS);

    let parser = Parser::new_ext(input, opts);
    let mut blocks = Vec::new();
    let mut current_kind: Option<MdBlockKind> = None;
    let mut current_buf = String::new();
    let mut current_meta = String::new();
    let mut in_blockquote = false;
    let mut ordered_index: Option<u64> = None;

    let flush = |blocks: &mut Vec<MarkdownBlock>,
                 kind: &mut Option<MdBlockKind>,
                 buf: &mut String,
                 meta: &mut String| {
        if let Some(k) = kind.take() {
            let trimmed = buf.trim_end().to_string();
            if !trimmed.is_empty() || k == MdBlockKind::Rule {
                blocks.push(MarkdownBlock {
                    kind: k,
                    text: trimmed,
                    meta: std::mem::take(meta),
                });
            }
        }
        buf.clear();
        meta.clear();
    };

    for event in parser {
        match event {
            Event::Start(tag) => match tag {
                Tag::Heading { level, .. } => {
                    flush(&mut blocks, &mut current_kind, &mut current_buf, &mut current_meta);
                    current_kind = Some(match level {
                        HeadingLevel::H1 => MdBlockKind::Heading1,
                        HeadingLevel::H2 => MdBlockKind::Heading2,
                        _ => MdBlockKind::Heading3,
                    });
                }
                Tag::Paragraph => {
                    if current_kind.is_none() {
                        current_kind = Some(if in_blockquote {
                            MdBlockKind::Quote
                        } else {
                            MdBlockKind::Paragraph
                        });
                    }
                }
                Tag::BlockQuote(_) => {
                    flush(&mut blocks, &mut current_kind, &mut current_buf, &mut current_meta);
                    in_blockquote = true;
                }
                Tag::List(start) => {
                    flush(&mut blocks, &mut current_kind, &mut current_buf, &mut current_meta);
                    ordered_index = start;
                }
                Tag::Item => {
                    flush(&mut blocks, &mut current_kind, &mut current_buf, &mut current_meta);
                    current_kind = Some(MdBlockKind::ListItem);
                    if let Some(ref mut n) = ordered_index {
                        current_meta = format!("{n}.");
                        *n += 1;
                    } else {
                        current_meta = "•".to_string();
                    }
                }
                Tag::CodeBlock(kind) => {
                    flush(&mut blocks, &mut current_kind, &mut current_buf, &mut current_meta);
                    current_kind = Some(MdBlockKind::CodeBlock);
                    current_meta = match kind {
                        pulldown_cmark::CodeBlockKind::Fenced(lang) => lang.to_string(),
                        pulldown_cmark::CodeBlockKind::Indented => String::new(),
                    };
                }
                Tag::Link { dest_url, .. } => {
                    if !is_safe_markdown_url(&dest_url) {
                        current_buf.push_str("[blocked-link] ");
                    }
                }
                _ => {}
            },
            Event::End(end) => match end {
                TagEnd::Heading(_) | TagEnd::Paragraph | TagEnd::CodeBlock | TagEnd::Item => {
                    flush(&mut blocks, &mut current_kind, &mut current_buf, &mut current_meta);
                }
                TagEnd::BlockQuote(_) => {
                    flush(&mut blocks, &mut current_kind, &mut current_buf, &mut current_meta);
                    in_blockquote = false;
                }
                TagEnd::List(_) => {
                    ordered_index = None;
                }
                _ => {}
            },
            Event::Text(text) | Event::Code(text) => {
                if current_kind.is_none() {
                    current_kind = Some(MdBlockKind::Paragraph);
                }
                current_buf.push_str(&text);
            }
            Event::SoftBreak => current_buf.push(' '),
            Event::HardBreak => current_buf.push('\n'),
            Event::TaskListMarker(checked) => {
                current_buf.push_str(if checked { "[x] " } else { "[ ] " });
            }
            Event::Rule => {
                flush(&mut blocks, &mut current_kind, &mut current_buf, &mut current_meta);
                blocks.push(MarkdownBlock {
                    kind: MdBlockKind::Rule,
                    text: String::new(),
                    meta: String::new(),
                });
            }
            _ => {}
        }
    }

    flush(&mut blocks, &mut current_kind, &mut current_buf, &mut current_meta);
    blocks
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_unsafe_markdown_links() {
        assert!(is_safe_markdown_url("https://github.com/ShakibNaim/RustPad"));
        assert!(!is_safe_markdown_url("javascript:alert(1)"));
        assert!(!is_safe_markdown_url("data:text/html,<script>"));
        assert!(!is_safe_markdown_url("//evil.example"));
    }

    #[test]
    fn parses_headings_lists_and_code() {
        let blocks = parse_markdown_blocks("# Title\n\n- item one\n\n```rust\nfn main() {}\n```");
        assert_eq!(blocks.len(), 3);
        assert_eq!(blocks[0].kind, MdBlockKind::Heading1);
        assert_eq!(blocks[1].kind, MdBlockKind::ListItem);
        assert_eq!(blocks[2].kind, MdBlockKind::CodeBlock);
    }
}
