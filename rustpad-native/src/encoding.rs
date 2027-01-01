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

impl EncodingId {
    pub fn label(self) -> &'static str {
        match self {
            EncodingId::Utf8 => "UTF-8",
            EncodingId::Utf8Bom => "UTF-8 BOM",
            EncodingId::Utf16Le => "UTF-16 LE",
            EncodingId::Ansi => "ANSI (Windows-1252)",
        }
    }

    pub fn next(self) -> Self {
        match self {
            EncodingId::Utf8 => EncodingId::Utf8Bom,
            EncodingId::Utf8Bom => EncodingId::Utf16Le,
            EncodingId::Utf16Le => EncodingId::Ansi,
            EncodingId::Ansi => EncodingId::Utf8,
        }
    }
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

impl LineEnding {
    pub fn label(self) -> &'static str {
        match self {
            LineEnding::Crlf => "Windows (CRLF)",
            LineEnding::Lf => "Unix (LF)",
            LineEnding::Cr => "Classic Mac (CR)",
        }
    }

    pub fn short(self) -> &'static str {
        match self {
            LineEnding::Crlf => "CRLF",
            LineEnding::Lf => "LF",
            LineEnding::Cr => "CR",
        }
    }

    pub fn next(self) -> Self {
        match self {
            LineEnding::Crlf => LineEnding::Lf,
            LineEnding::Lf => LineEnding::Cr,
            LineEnding::Cr => LineEnding::Crlf,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DecodedDocument {
    pub text_lf: String,
    pub encoding: EncodingId,
    pub ambiguous: bool,
    pub line_ending: LineEnding,
    pub mixed_line_endings: bool,
}

pub fn normalize_to_lf(input: &str) -> String {
    input.replace("\r\n", "\n").replace('\r', "\n")
}

pub fn apply_line_ending(input: &str, eol: LineEnding) -> String {
    let lf = normalize_to_lf(input);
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

/// Strictly inspects BOM and UTF-8 validity, normalizing the active buffer to `\n`
/// for `ropey::Rope` while preserving encoding & line-ending metadata for lossless round-trips.
pub fn decode_bytes(raw: &[u8]) -> DecodedDocument {
    if raw.starts_with(&[0xEF, 0xBB, 0xBF]) {
        let (cow, _, _) = UTF_8.decode(&raw[3..]);
        let (eol, mixed) = detect_line_ending(&cow);
        return DecodedDocument {
            text_lf: normalize_to_lf(&cow),
            encoding: EncodingId::Utf8Bom,
            ambiguous: false,
            line_ending: eol,
            mixed_line_endings: mixed,
        };
    }

    if raw.starts_with(&[0xFF, 0xFE]) {
        let (cow, _, _) = UTF_16LE.decode(&raw[2..]);
        let (eol, mixed) = detect_line_ending(&cow);
        return DecodedDocument {
            text_lf: normalize_to_lf(&cow),
            encoding: EncodingId::Utf16Le,
            ambiguous: false,
            line_ending: eol,
            mixed_line_endings: mixed,
        };
    }

    match std::str::from_utf8(raw) {
        Ok(valid) => {
            let (eol, mixed) = detect_line_ending(valid);
            DecodedDocument {
                text_lf: normalize_to_lf(valid),
                encoding: EncodingId::Utf8,
                ambiguous: false,
                line_ending: eol,
                mixed_line_endings: mixed,
            }
        }
        Err(_) => {
            let (cow, _, _) = WINDOWS_1252.decode(raw);
            let (eol, mixed) = detect_line_ending(&cow);
            DecodedDocument {
                text_lf: normalize_to_lf(&cow),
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
    fn roundtrip_utf8_bom_and_utf16le() {
        let bom = encode_text("hello\nworld", EncodingId::Utf8Bom, LineEnding::Crlf);
        let d_bom = decode_bytes(&bom);
        assert_eq!(d_bom.encoding, EncodingId::Utf8Bom);
        assert_eq!(d_bom.line_ending, LineEnding::Crlf);
        assert!(!d_bom.ambiguous);
        assert_eq!(d_bom.text_lf, "hello\nworld");

        let utf16 = encode_text("Rustpad 🦀\nOK", EncodingId::Utf16Le, LineEnding::Lf);
        let d_16 = decode_bytes(&utf16);
        assert_eq!(d_16.encoding, EncodingId::Utf16Le);
        assert_eq!(d_16.line_ending, LineEnding::Lf);
        assert_eq!(d_16.text_lf, "Rustpad 🦀\nOK");
    }

    #[test]
    fn flags_ambiguous_legacy_bytes() {
        let raw = &[0x43u8, 0x61, 0x66, 0xE9, 0x20, 0x97];
        let decoded = decode_bytes(raw);
        assert_eq!(decoded.encoding, EncodingId::Ansi);
        assert!(decoded.ambiguous);
    }
}
