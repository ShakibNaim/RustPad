import type { EncodingConfidence, EncodingId, LineEnding } from '../../types.ts';

export interface DecodedBuffer {
  text: string;
  encoding: EncodingId;
  confidence: EncodingConfidence;
  lineEnding: LineEnding;
  hasMixedLineEndings: boolean;
  /** Preserved raw bytes whenever confidence is 'ambiguous' */
  rawBytes?: Uint8Array;
  note?: string;
}

/** Detect line endings in decoded text without silently dropping CR/CRLF distinctions */
export function detectLineEnding(
  text: string,
  fallback: LineEnding = 'CRLF'
): { lineEnding: LineEnding; hasMixed: boolean } {
  let crlf = 0;
  let lf = 0;
  let cr = 0;

  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    if (ch === 13) {
      if (i + 1 < text.length && text.charCodeAt(i + 1) === 10) {
        crlf++;
        i++;
      } else {
        cr++;
      }
    } else if (ch === 10) {
      lf++;
    }
  }

  const kinds = (crlf > 0 ? 1 : 0) + (lf > 0 ? 1 : 0) + (cr > 0 ? 1 : 0);
  if (kinds === 0) {
    return { lineEnding: fallback, hasMixed: false };
  }

  let lineEnding: LineEnding = fallback;
  if (crlf >= lf && crlf >= cr) lineEnding = 'CRLF';
  else if (lf >= crlf && lf >= cr) lineEnding = 'LF';
  else lineEnding = 'CR';

  return { lineEnding, hasMixed: kinds > 1 };
}

/** Normalize line endings to LF for internal CodeMirror storage */
export function normalizeToLF(text: string): string {
  if (!text.includes('\r')) return text;
  return text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
}

/** Apply target line ending when serializing to bytes or exporting */
export function applyLineEnding(text: string, eol: LineEnding): string {
  const lf = normalizeToLF(text);
  if (eol === 'LF') return lf;
  if (eol === 'CRLF') return lf.replace(/\n/g, '\r\n');
  return lf.replace(/\n/g, '\r');
}

/** Windows-1252 decode table for 0x80..0x9F control/punctuation bytes */
const CP1252_EXTRA: Record<number, number> = {
  0x80: 0x20ac,
  0x82: 0x201a,
  0x83: 0x0192,
  0x84: 0x201e,
  0x85: 0x2026,
  0x86: 0x2020,
  0x87: 0x2021,
  0x88: 0x02c6,
  0x89: 0x2030,
  0x8a: 0x0160,
  0x8b: 0x2039,
  0x8c: 0x0152,
  0x8e: 0x017d,
  0x91: 0x2018,
  0x92: 0x2019,
  0x93: 0x201c,
  0x94: 0x201d,
  0x95: 0x2022,
  0x96: 0x2013,
  0x97: 0x2014,
  0x98: 0x02dc,
  0x99: 0x2122,
  0x9a: 0x0161,
  0x9b: 0x203a,
  0x9c: 0x0153,
  0x9e: 0x017e,
  0x9f: 0x0178,
};

export function decodeWindows1252(bytes: Uint8Array): string {
  let out = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const end = Math.min(i + chunkSize, bytes.length);
    const codes = new Array<number>(end - i);
    for (let j = i; j < end; j++) {
      const b = bytes[j];
      codes[j - i] = CP1252_EXTRA[b] ?? b;
    }
    out += String.fromCharCode(...codes);
  }
  return out;
}

export function decodeLatin1(bytes: Uint8Array): string {
  let out = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const end = Math.min(i + chunkSize, bytes.length);
    const codes = new Array<number>(end - i);
    for (let j = i; j < end; j++) {
      codes[j - i] = bytes[j];
    }
    out += String.fromCharCode(...codes);
  }
  return out;
}

/** Decode bytes into text with exact BOM sniffing and honest ambiguous-ANSI reporting */
export function decodeBytes(
  bytes: Uint8Array,
  fallbackEol: LineEnding = 'CRLF'
): DecodedBuffer {
  if (bytes.length === 0) {
    return {
      text: '',
      encoding: 'utf-8',
      confidence: 'exact',
      lineEnding: fallbackEol,
      hasMixedLineEndings: false,
    };
  }

  // UTF-8 BOM (EF BB BF)
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    const decoder = new TextDecoder('utf-8', { fatal: false });
    const raw = decoder.decode(bytes.subarray(3));
    const eol = detectLineEnding(raw, fallbackEol);
    return {
      text: normalizeToLF(raw),
      encoding: 'utf-8-bom',
      confidence: 'exact',
      lineEnding: eol.lineEnding,
      hasMixedLineEndings: eol.hasMixed,
    };
  }

  // UTF-16 LE BOM (FF FE)
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    const decoder = new TextDecoder('utf-16le', { fatal: false });
    const raw = decoder.decode(bytes.subarray(2));
    const eol = detectLineEnding(raw, fallbackEol);
    return {
      text: normalizeToLF(raw),
      encoding: 'utf-16le',
      confidence: 'exact',
      lineEnding: eol.lineEnding,
      hasMixedLineEndings: eol.hasMixed,
    };
  }

  // Strict UTF-8 check
  try {
    const strictUtf8 = new TextDecoder('utf-8', { fatal: true });
    const raw = strictUtf8.decode(bytes);
    const eol = detectLineEnding(raw, fallbackEol);
    return {
      text: normalizeToLF(raw),
      encoding: 'utf-8',
      confidence: 'exact',
      lineEnding: eol.lineEnding,
      hasMixedLineEndings: eol.hasMixed,
    };
  } catch {
    // Non-UTF-8 byte sequence: do NOT silently pretend it's lossless ANSI.
    // Preserve raw bytes and flag confidence as 'ambiguous'.
    const previewWin1252 = decodeWindows1252(bytes);
    const eol = detectLineEnding(previewWin1252, fallbackEol);
    return {
      text: normalizeToLF(previewWin1252),
      encoding: 'ansi',
      confidence: 'ambiguous',
      lineEnding: eol.lineEnding,
      hasMixedLineEndings: eol.hasMixed,
      rawBytes: new Uint8Array(bytes),
      note: 'This file contains byte sequences that are not valid UTF-8. Original bytes are preserved until you choose a decoding.',
    };
  }
}

/** Re-decode preserved ambiguous raw bytes with a user-selected strategy */
export function redecodeRawBytes(
  rawBytes: Uint8Array,
  strategy: 'win1252' | 'latin1' | 'utf8-lossy' | 'utf16le',
  fallbackEol: LineEnding = 'CRLF'
): DecodedBuffer {
  let raw = '';
  let encoding: EncodingId = 'ansi';
  if (strategy === 'win1252') {
    raw = decodeWindows1252(rawBytes);
    encoding = 'ansi';
  } else if (strategy === 'latin1') {
    raw = decodeLatin1(rawBytes);
    encoding = 'ansi';
  } else if (strategy === 'utf16le') {
    const decoder = new TextDecoder('utf-16le', { fatal: false });
    raw = decoder.decode(rawBytes);
    encoding = 'utf-16le';
  } else {
    const decoder = new TextDecoder('utf-8', { fatal: false });
    raw = decoder.decode(rawBytes);
    encoding = 'utf-8';
  }
  const eol = detectLineEnding(raw, fallbackEol);
  return {
    text: normalizeToLF(raw),
    encoding,
    confidence: 'exact',
    lineEnding: eol.lineEnding,
    hasMixedLineEndings: eol.hasMixed,
  };
}

/** Encode text into exact byte representation including BOM and target line endings */
export function encodeTextToBytes(
  text: string,
  encoding: EncodingId,
  lineEnding: LineEnding
): Uint8Array {
  const withEol = applyLineEnding(text, lineEnding);

  if (encoding === 'utf-8') {
    return new TextEncoder().encode(withEol);
  }

  if (encoding === 'utf-8-bom') {
    const body = new TextEncoder().encode(withEol);
    const out = new Uint8Array(3 + body.length);
    out[0] = 0xef;
    out[1] = 0xbb;
    out[2] = 0xbf;
    out.set(body, 3);
    return out;
  }

  if (encoding === 'utf-16le') {
    const out = new Uint8Array(2 + withEol.length * 2);
    out[0] = 0xff;
    out[1] = 0xfe;
    for (let i = 0; i < withEol.length; i++) {
      const code = withEol.charCodeAt(i);
      out[2 + i * 2] = code & 0xff;
      out[2 + i * 2 + 1] = (code >> 8) & 0xff;
    }
    return out;
  }

  // Windows-1252 / ANSI best-effort reverse map (ASCII + CP1252 extra + Latin-1)
  const reverseExtra = new Map<number, number>();
  for (const [byte, cp] of Object.entries(CP1252_EXTRA)) {
    reverseExtra.set(cp, Number(byte));
  }
  const out = new Uint8Array(withEol.length);
  for (let i = 0; i < withEol.length; i++) {
    const code = withEol.charCodeAt(i);
    if (code <= 0x7f || (code >= 0xa0 && code <= 0xff)) {
      out[i] = code;
    } else if (reverseExtra.has(code)) {
      out[i] = reverseExtra.get(code)!;
    } else {
      out[i] = 0x3f; // '?' substitution for unrepresentable codepoint in ANSI
    }
  }
  return out;
}

export function formatEncodingLabel(
  encoding: EncodingId,
  confidence: EncodingConfidence = 'exact'
): string {
  const base =
    encoding === 'utf-8'
      ? 'UTF-8'
      : encoding === 'utf-8-bom'
        ? 'UTF-8 BOM'
        : encoding === 'utf-16le'
          ? 'UTF-16 LE'
          : 'ANSI';
  return confidence === 'ambiguous' ? `${base} (?)` : base;
}

export function convertUnicodeHexAtCursor(
  text: string,
  anchor: number,
  head: number
): { from: number; to: number; insert: string } | null {
  // If user selected a single character (or surrogate pair), convert char -> hex
  if (anchor !== head) {
    const from = Math.min(anchor, head);
    const to = Math.max(anchor, head);
    const selected = text.slice(from, to);
    const cp = selected.codePointAt(0);
    if (cp !== undefined && selected.length === (cp > 0xffff ? 2 : 1)) {
      return {
        from,
        to,
        insert: cp.toString(16).toUpperCase().padStart(4, '0'),
      };
    }
  }

  // Otherwise inspect up to 6 hex chars immediately before cursor
  const before = text.slice(Math.max(0, head - 6), head);
  const match = /(?:U\+|0x)?([0-9A-Fa-f]{2,6})$/.exec(before);
  if (match) {
    const hexStr = match[1];
    const cp = parseInt(hexStr, 16);
    if (!Number.isNaN(cp) && cp >= 0x20 && cp <= 0x10ffff) {
      return {
        from: head - match[0].length,
        to: head,
        insert: String.fromCodePoint(cp),
      };
    }
  }

  return null;
}
