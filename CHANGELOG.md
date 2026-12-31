# Changelog

## [0.1.0] — Initial Windows 11 Release

### Added
- **Graphite Mica Dark UI** — quiet dark-mode-only interface with `#191a1e` canvas, **Rust** in orange (`#d97757`), and **pad** in white (`#f0f0f2`).
- **Windows 11 Notepad Parity** — draggable tabs, middle-click close, dirty indicators, `Save / Don't Save / Cancel` prompts, right-click tab menu, Recent Files, `Save All`, `Revert`, `Print`, `Time/Date (F5)`, `Go To Line (Ctrl+G)`, `Zoom`, `Word Wrap (Alt+Z)`, `Match Bracket (Ctrl+})`, and `Unicode Hex Toggle (Alt+X)`.
- **CodeMirror 6 Editor Engine** — viewport rendering, auto line numbers (code on / plain text off), smart spellcheck (off for code & logs), and 25 lazy-loaded language grammars.
- **Contextual Markdown Tools** — lightweight formatting bar shown only on Markdown files plus safe React-based Raw / Formatted preview (no raw HTML injection).
- **Encoding & Line Ending Integrity** — `UTF-8`, `UTF-8 BOM`, `UTF-16 LE`, and honest ambiguous legacy `ANSI` detection with raw byte preservation; `CRLF`, `LF`, `CR`, and mixed-EOL detection.
- **Native Rust Safety Layer** — canonical `AllowedPaths` allowlist, exclusive atomic temp-file writes (`create_new` + `sync_all` + rollback backup), monotonic crash-recovery snapshots, open-tabs-only file watcher, and external-change **Reload / Keep / Compare**.
- **Find & Replace Hardening** — cancellable chunked search, nested-quantifier regex guard, and 450 ms time budget.
- **Settings & About** — typography, editor defaults, large-file processing budgets, recovery retention, session reset, and About section crediting **Naibur Shakib**.
