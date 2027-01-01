use std::time::{Duration, Instant};

use regex::{Regex, RegexBuilder};
use ropey::Rope;

#[derive(Debug, Clone)]
pub struct SearchMatch {
    pub start_byte: usize,
    pub end_byte: usize,
    pub start_char: usize,
    pub end_char: usize,
}

#[derive(Debug, Clone)]
pub struct SearchOptions {
    pub query: String,
    pub match_case: bool,
    pub whole_word: bool,
    pub use_regex: bool,
}

/// Rejects nested quantifiers (e.g. `(a+)+`, `(.*)*`) and oversized patterns to prevent ReDoS.
pub fn validate_regex_safety(pattern: &str) -> Result<(), String> {
    if pattern.len() > 256 {
        return Err("Regex pattern exceeds 256-character safety limit.".to_string());
    }
    let bytes = pattern.as_bytes();
    let mut group_has_quantifier = Vec::<bool>::new();
    let mut i = 0usize;
    while i < bytes.len() {
        let ch = bytes[i];
        if ch == b'\\' {
            i += 2;
            continue;
        }
        match ch {
            b'(' => group_has_quantifier.push(false),
            b')' => {
                let inner_had = group_has_quantifier.pop().unwrap_or(false);
                if inner_had
                    && i + 1 < bytes.len()
                    && matches!(bytes[i + 1], b'+' | b'*' | b'{')
                {
                    return Err("Nested quantifier regex blocked for responsiveness safety.".to_string());
                }
            }
            b'+' | b'*' => {
                if let Some(last) = group_has_quantifier.last_mut() {
                    *last = true;
                }
            }
            _ => {}
        }
        i += 1;
    }
    Ok(())
}

pub fn compile_search_regex(opts: &SearchOptions) -> Result<Regex, String> {
    if opts.query.is_empty() {
        return Err("Empty search query".to_string());
    }
    if opts.use_regex {
        validate_regex_safety(&opts.query)?;
    }
    let escaped = if opts.use_regex {
        opts.query.clone()
    } else {
        regex::escape(&opts.query)
    };
    let pattern = if opts.whole_word {
        format!(r"\b(?:{escaped})\b")
    } else {
        escaped
    };
    RegexBuilder::new(&pattern)
        .case_insensitive(!opts.match_case)
        .size_limit(1 << 20)
        .build()
        .map_err(|e| format!("Invalid pattern: {e}"))
}

pub fn find_all_in_rope(
    rope: &Rope,
    opts: &SearchOptions,
    max_matches: usize,
) -> Result<(Vec<SearchMatch>, bool), String> {
    if opts.query.is_empty() {
        return Ok((Vec::new(), false));
    }
    let re = compile_search_regex(opts)?;
    let text = rope.to_string();
    let start = Instant::now();
    let budget = Duration::from_millis(450);

    let mut out = Vec::new();
    let mut truncated = false;
    for m in re.find_iter(&text) {
        if m.start() == m.end() {
            continue;
        }
        let start_char = rope.byte_to_char(m.start());
        let end_char = rope.byte_to_char(m.end());
        out.push(SearchMatch {
            start_byte: m.start(),
            end_byte: m.end(),
            start_char,
            end_char,
        });
        if out.len() >= max_matches || start.elapsed() > budget {
            truncated = true;
            break;
        }
    }
    Ok((out, truncated))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_nested_quantifier_redos() {
        assert!(validate_regex_safety("(a+)+").is_err());
        assert!(validate_regex_safety("fn\\s+[a-z_]+").is_ok());
    }

    #[test]
    fn finds_case_insensitive_and_whole_word() {
        let rope = Rope::from_str("Rust rustpad RUST");
        let (matches, _) = find_all_in_rope(
            &rope,
            &SearchOptions {
                query: "rust".into(),
                match_case: false,
                whole_word: true,
                use_regex: false,
            },
            100,
        )
        .unwrap();
        assert_eq!(matches.len(), 2);
    }
}
