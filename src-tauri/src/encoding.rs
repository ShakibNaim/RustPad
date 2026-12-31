use encoding_rs::{UTF_16LE, UTF_8, WINDOWS_1252};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum EncodingId {
    #[serde(rename = "utf-8")]
    Utf8,
    #[serde(rename = "utf-8-bom")]
    Utf8Bom,
    #[serde(rename = "utf-16le")]
    Utf16Le,
    #[serde(rename = "ansi")]
    Ansi,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum LineEnding {
    #[serde(rename = "CRLF")]
    Crlf,
    #[serde(rename = "LF")]
    Lf,
    #[serde(rename = "CR")]
    Cr,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct DecodeReport {
    pub encoding: EncodingId,
    pub ambiguous: bool,
    pub line_ending: LineEnding,
    pub mixed_line_endings: bool,
}

pub fn apply_line_ending(input: &str, eol: LineEnding) -> String {
    let lf = input.replace("\r\n", "\n").replace('\r', "\n");
    match eol {
        LineEnding::Lf => lf,
        LineEnding::Crlf => lf.replace('\n', "\r\n"),
        LineEnding::Cr => lf.replace('\n', "\r"),
    }
}

pub fn detect_line_ending(input: &str) -> (LineEnding, bool) {
    let bytes = input.as_bytes();
    let (mut crlf, mut lf, mut cr) = (0usize, 0usize, 0usize);
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'\r' => {
                if i + 1 < bytes.len() && bytes[i + 1] == b'\n' {
                    crlf += 1;
                    i += 1;
                } else {
                    cr += 1;
                }
            }
            b'\n' => lf += 1,
            _ => {}
        }
        i += 1;
    }
    let kinds = usize::from(crlf > 0) + usize::from(lf > 0) + usize::from(cr > 0);
    let chosen = if crlf >= lf && crlf >= cr && crlf > 0 {
        LineEnding::Crlf
    } else if lf >= crlf && lf >= cr && lf > 0 {
        LineEnding::Lf
    } else if cr > 0 {
        LineEnding::Cr
    } else {
        LineEnding::Crlf
    };
    (chosen, kinds > 1)
}

/// Strictly inspects BOM and UTF-8 validity. Never silently labels unknown
/// legacy bytes as lossless ANSI; flags `ambiguous = true` so the UI prompts safely.
pub fn inspect_bytes(raw: &[u8]) -> DecodeReport {
    if raw.starts_with(&[0xEF, 0xBB, 0xBF]) {
        let (cow, _, _) = UTF_8.decode(&raw[3..]);
        let (eol, mixed) = detect_line_ending(&cow);
        return DecodeReport {
            encoding: EncodingId::Utf8Bom,
            ambiguous: false,
            line_ending: eol,
            mixed_line_endings: mixed,
        };
    }

    if raw.starts_with(&[0xFF, 0xFE]) {
        let (cow, _, _) = UTF_16LE.decode(&raw[2..]);
        let (eol, mixed) = detect_line_ending(&cow);
        return DecodeReport {
            encoding: EncodingId::Utf16Le,
            ambiguous: false,
            line_ending: eol,
            mixed_line_endings: mixed,
        };
    }

    match std::str::from_utf8(raw) {
        Ok(valid) => {
            let (eol, mixed) = detect_line_ending(valid);
            DecodeReport {
                encoding: EncodingId::Utf8,
                ambiguous: false,
                line_ending: eol,
                mixed_line_endings: mixed,
            }
        }
        Err(_) => {
            let (cow, _, _) = WINDOWS_1252.decode(raw);
            let (eol, mixed) = detect_line_ending(&cow);
            DecodeReport {
                encoding: EncodingId::Ansi,
                ambiguous: true,
                line_ending: eol,
                mixed_line_endings: mixed,
            }
        }
    }
}

pub fn encode_text(text: &str, encoding: EncodingId, eol: LineEnding) -> Vec<u8> {
    let normalized = apply_line_ending(text, eol);
    match encoding {
        EncodingId::Utf8 => normalized.into_bytes(),
        EncodingId::Utf8Bom => {
            let mut out = Vec::with_capacity(3 + normalized.len());
            out.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
            out.extend_from_slice(normalized.as_bytes());
            out
        }
        EncodingId::Utf16Le => {
            let mut out = Vec::with_capacity(2 + normalized.len() * 2);
            out.extend_from_slice(&[0xFF, 0xFE]);
            for unit in normalized.encode_utf16() {
                out.extend_from_slice(&unit.to_le_bytes());
            }
            out
        }
        EncodingId::Ansi => {
            let (cow, _, _) = WINDOWS_1252.encode(&normalized);
            cow.into_owned()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_utf8_bom_crlf() {
        let bytes = encode_text("hello\nworld", EncodingId::Utf8Bom, LineEnding::Crlf);
        assert!(bytes.starts_with(&[0xEF, 0xBB, 0xBF]));
        let report = inspect_bytes(&bytes);
        assert_eq!(report.encoding, EncodingId::Utf8Bom);
        assert!(!report.ambiguous);
        assert_eq!(report.line_ending, LineEnding::Crlf);
    }

    #[test]
    fn roundtrip_utf16le_lf() {
        let bytes = encode_text("Rustpad 🦀\nOK", EncodingId::Utf16Le, LineEnding::Lf);
        assert!(bytes.starts_with(&[0xFF, 0xFE]));
        let report = inspect_bytes(&bytes);
        assert_eq!(report.encoding, EncodingId::Utf16Le);
        assert!(!report.ambiguous);
        assert_eq!(report.line_ending, LineEnding::Lf);
    }

    #[test]
    fn flags_ambiguous_legacy_bytes() {
        let raw = &[0x43u8, 0x61, 0x66, 0xE9, 0x20, 0x97, 0x20, 0x80];
        let report = inspect_bytes(raw);
        assert_eq!(report.encoding, EncodingId::Ansi);
        assert!(report.ambiguous);
    }
}
