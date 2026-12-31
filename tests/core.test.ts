import assert from 'node:assert/strict';
import {
  applyLineEnding,
  convertUnicodeHexAtCursor,
  decodeBytes,
  detectLineEnding,
  encodeTextToBytes,
  redecodeRawBytes,
} from '../src/features/encoding/encoding.ts';
import { evaluateSnapshotEligibility, hashText } from '../src/features/recovery/hash.ts';
import { compileSearchPattern } from '../src/editor/searchEngine.ts';
import { SHORTCUT_MANIFEST } from '../src/features/shortcuts/shortcuts.ts';
import { detectLanguage, LANGUAGES } from '../src/editor/languages.ts';
import { sanitizeHref } from '../src/features/markdown/SafeMarkdownPreview.tsx';
import type { RecoverySnapshot } from '../src/types.ts';

function run(name: string, fn: () => void) {
  fn();
  console.log(`PASS  ${name}`);
}

run('UTF-8 BOM + CRLF round-trip', () => {
  const bytes = encodeTextToBytes('hello\nrustpad', 'utf-8-bom', 'CRLF');
  assert.deepEqual(Array.from(bytes.slice(0, 3)), [0xef, 0xbb, 0xbf]);
  const decoded = decodeBytes(bytes);
  assert.equal(decoded.encoding, 'utf-8-bom');
  assert.equal(decoded.confidence, 'exact');
  assert.equal(decoded.lineEnding, 'CRLF');
  assert.equal(decoded.text, 'hello\nrustpad');
});

run('UTF-16 LE + LF with emoji & combining marks round-trip', () => {
  const sample = 'Rustpad 🦀 café e\u0301\nLine 2';
  const bytes = encodeTextToBytes(sample, 'utf-16le', 'LF');
  assert.deepEqual(Array.from(bytes.slice(0, 2)), [0xff, 0xfe]);
  const decoded = decodeBytes(bytes);
  assert.equal(decoded.encoding, 'utf-16le');
  assert.equal(decoded.confidence, 'exact');
  assert.equal(decoded.lineEnding, 'LF');
  assert.equal(decoded.text, sample);
});

run('Ambiguous legacy ANSI bytes are preserved and flagged', () => {
  const raw = new Uint8Array([0x43, 0x61, 0x66, 0xe9, 0x20, 0x97, 0x20, 0x80]);
  const decoded = decodeBytes(raw);
  assert.equal(decoded.encoding, 'ansi');
  assert.equal(decoded.confidence, 'ambiguous');
  assert.ok(decoded.rawBytes && decoded.rawBytes.length === raw.length);
  const resolved = redecodeRawBytes(decoded.rawBytes!, 'win1252');
  assert.equal(resolved.confidence, 'exact');
  assert.ok(resolved.text.includes('Café'));
  assert.ok(resolved.text.includes('€'));
});

run('Mixed line ending detection & conversion', () => {
  const mixed = 'a\r\nb\nc\rd';
  const res = detectLineEnding(mixed);
  assert.equal(res.hasMixed, true);
  assert.equal(applyLineEnding(mixed, 'CRLF'), 'a\r\nb\r\nc\r\nd');
  assert.equal(applyLineEnding(mixed, 'LF'), 'a\nb\nc\nd');
  assert.equal(applyLineEnding(mixed, 'CR'), 'a\rb\rc\rd');
});

run('Recovery rejects stale generation & already-saved disk hash', () => {
  const makeSnap = (gen: number, savedHash: string, snapHash: string): RecoverySnapshot => ({
    snapshotId: 's1',
    tabId: 't1',
    title: 'main.rs',
    docGeneration: gen,
    savedContentHash: savedHash,
    snapshotContentHash: snapHash,
    content: 'fn x() {}',
    encoding: 'utf-8',
    lineEnding: 'LF',
    languageId: 'rust',
    cursor: { anchor: 0, head: 0 },
    scrollTop: 0,
    isDirty: true,
    savedAt: Date.now(),
  });

  // Stale generation
  const stale = evaluateSnapshotEligibility(makeSnap(2, 'a', 'b'), {
    docGeneration: 5,
    savedContentHash: 'c',
    diskContentHash: 'c',
  });
  assert.equal(stale.eligible, false);
  assert.equal(stale.reason, 'stale_generation');

  // Matches saved disk
  const sameAsDisk = evaluateSnapshotEligibility(makeSnap(5, 'a', 'disk'), {
    docGeneration: 5,
    savedContentHash: 'a',
    diskContentHash: 'disk',
  });
  assert.equal(sameAsDisk.eligible, false);
  assert.equal(sameAsDisk.reason, 'matches_saved_disk');

  // Valid newer dirty snapshot
  const ok = evaluateSnapshotEligibility(makeSnap(6, 'a', 'dirty'), {
    docGeneration: 5,
    savedContentHash: 'a',
    diskContentHash: 'disk',
  });
  assert.equal(ok.eligible, true);
});

run('Deterministic content hashing detects single-char changes', () => {
  assert.equal(hashText('abc'), hashText('abc'));
  assert.notEqual(hashText('abc'), hashText('abd'));
});

run('Invalid regex is caught safely without throwing', () => {
  const bad = compileSearchPattern({
    query: '[unclosed',
    caseSensitive: false,
    wholeWord: false,
    regex: true,
  });
  assert.equal(bad.regex, null);
  assert.ok(bad.error);
});

run('Alt+X Unicode hex conversion both directions', () => {
  const hexToChar = convertUnicodeHexAtCursor('dash 2014', 9, 9);
  assert.deepEqual(hexToChar, { from: 5, to: 9, insert: '—' });

  const charToHex = convertUnicodeHexAtCursor('—', 0, 1);
  assert.deepEqual(charToHex, { from: 0, to: 1, insert: '2014' });
});

run('Language registry covers 24+ formats & auto-detection works', () => {
  assert.ok(LANGUAGES.length >= 24);
  assert.equal(detectLanguage('lib.rs'), 'rust');
  assert.equal(detectLanguage('Cargo.toml'), 'toml');
  assert.equal(detectLanguage('server.log'), 'log');
  assert.equal(detectLanguage('notes.md'), 'markdown');
  assert.equal(detectLanguage('app.tsx'), 'tsx');
  assert.equal(detectLanguage('script', '#!/usr/bin/env python3\nprint(1)'), 'python');
});

run('Shortcut manifest flags key WebView2-reserved chords', () => {
  const reserved = new Set(
    SHORTCUT_MANIFEST.filter((s) => s.webview2Reserved).map((s) => s.keys)
  );
  for (const chord of ['Ctrl+N', 'Ctrl+O', 'Ctrl+S', 'Ctrl+W', 'Ctrl+F', 'Ctrl+H', 'Ctrl+G', 'Ctrl+P', 'F3', 'F5']) {
    assert.ok(reserved.has(chord), `Expected ${chord} to be marked webview2Reserved`);
  }
});

run('Markdown link sanitizer blocks unsafe schemes, control chars, and protocol-relative URLs', () => {
  assert.equal(sanitizeHref('javascript:alert(1)'), null);
  assert.equal(sanitizeHref('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeHref('//evil.example/payload'), null);
  assert.equal(sanitizeHref('https://example.com\n/evil'), null);
  assert.equal(sanitizeHref('https://example.com/docs'), 'https://example.com/docs');
  assert.equal(sanitizeHref('#overview'), '#overview');
  assert.equal(sanitizeHref('./README.md'), './README.md');
});

run('Search compiler blocks nested-quantifier ReDoS and oversized regex patterns', () => {
  const nested = compileSearchPattern({
    query: '(a+)+$',
    caseSensitive: false,
    wholeWord: false,
    regex: true,
  });
  assert.equal(nested.regex, null);
  assert.ok(nested.error);

  const oversized = compileSearchPattern({
    query: 'a'.repeat(600),
    caseSensitive: false,
    wholeWord: false,
    regex: true,
  });
  assert.equal(oversized.regex, null);
  assert.ok(oversized.error);
});

console.log('\nAll Rustpad core unit tests passed.');
