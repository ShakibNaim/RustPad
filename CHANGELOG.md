# Changelog

## [0.2.2] — Windows 11 Notepad Interface Redesign

### Added
- **Exact Gen 1/2 & Windows 11 Notepad Interface (`rustpad/ui/main.slint`)** — pure-Rust Slint UI redesigned with connected browser-style tabs (2px rust top accent, dirty dot turning to `×` on hover, middle-click close, right-click context menu, far-right `⚙` gear button), classic `File` / `Edit` / `View` dropdown menu bar with `Recent Files`, toggleable contextual Markdown toolbar, and clean Graphite Mica Dark layering (`#191a1e` / `#16171a` / `#141518` / `#202124` / `#27282c` / `#d97757`).
- **Full-Page Windows 11 Settings View** — scrollable card-based Settings page (`←` Back button, pill toggles, dropdown selectors) covering **Appearance**, **Editor**, **Files & Startup**, **Windows Integration** (live per-component diagnostics, expandable 66-extension list, portable confirmation, `Open Windows Default Apps`, `Repair / Register`, `Remove`), **Recovery & Data** (`Reset defaults`, `Clear local data`), and **About** (`Version 0.2.2`, `Auto-updater: Off (offline only)`, `Naibur Shakib`).
- **Interactive Status Bar Popovers & Parity Dialogs** — clickable `Ln, Col`, `chars · words` / `selected`, `Read-only`, `Mixed EOL`, `Raw MD / Formatted`, and upward popovers for **Zoom %**, **Line Ending (`CRLF`/`LF`/`CR`)**, **Encoding**, and searchable **Language** picker (25 formats + Auto-detect). Added `Save / Don't Save / Cancel` confirmation modal, floating **Find & Replace** card, **Go To Line** modal, **Keyboard Shortcuts** modal, `Save All`, `Revert to Saved`, `Duplicate Tab`, `Close Others` / `Close to Right` / `Close All`, `Copy File Name`, `Time / Date (F5)`, `Match Bracket (Ctrl+})`, and `Unicode Hex Toggle (Alt+X)`.
- **Persistent Preferences & Recovery Controls (`rustpad/src/session.rs`)** — backward-compatible preference schema storing font family/size, line height, word wrap, line-numbers policy, tab size, indentation mode, status bar & Markdown toolbar visibility, startup behavior, default encoding/EOL, recovery toggle, and recent files.

### Fixed
- **NSIS Installer Encoding & Stale Release Assets** — replaced non-ASCII installer symbols with clean ASCII (`-` / `|`) and passed `/INPUTCHARSET UTF8` to `makensis.exe` to prevent mojibake; isolated branch pushes to `v<version>-pre.<short-sha>` pre-releases so stable `Latest` releases are never modified or stripped of assets.
- **Trust, Security & Build Hygiene** — migrated native icons and NSIS bitmaps into `rustpad/assets/`, removed legacy `src-tauri/`, clearly labeled the browser preview as an interactive demo, added `cargo audit` gating with expiring advisory exceptions (`rustpad/audit-exceptions.toml`) and a weekly schedule, removed `.pfx` certificate secrets in favor of transparent unsigned builds with SHA-256 verification (planned SignPath reapplication), added save/reopen, session recovery, and `.txt` registry restoration tests (plus a Windows silent install/uninstall CI smoke test), cleaned dead-code/unused warnings across `rustpad/src/`, and added optional Slint renderer Cargo features (`renderer-software`, `renderer-femtovg`) benchmarked on Windows CI.

---

## [0.2.1] — Windows 11 Release

### Added
- **Unified `Rustpad` Desktop App (`rustpad/`)** — Slint Fluent Dark editor (`ropey`, `syntect` 25 languages, native `pulldown-cmark` Markdown preview, exact `UTF-8`/`UTF-8 BOM`/`UTF-16 LE`/`ANSI` encodings, `CRLF`/`LF`/`CR` line endings, Find/Replace with ReDoS guard, atomic `.rustpad.bak` saves, and local session recovery).
- **Windows 11 Installer & Shell Integration** — embedded high-DPI `.ico` icon & `0.2.1.0` File Properties metadata, Graphite Mica Dark **per-user NSIS installer (`Rustpad_0.2.1_x64-setup.exe`)** with **Start Menu shortcut**, **Desktop shortcut**, and **Windows 11 Explorer integration** checkboxes, `RegisteredApplications`, 66 Open With types, `Open with Rustpad` Explorer context menu, `New → Text Document`, Add/Remove Programs uninstaller, in-app Settings Repair/Remove controls, and token-authenticated single-instance Explorer tab forwarding.

### Changed
- **Unified Naming & Streamlined `Latest` Releases (`.github/workflows/release.yml`)** — standardized everything to **Rustpad** (differentiated strictly by version/tag) and publishes just the **2 latest executables** (`Rustpad_0.2.1_x64-setup.exe` and `Rustpad_0.2.1_x64-portable.exe` plus `SHA256SUMS.txt`) tagged **`Latest`**.
- **Clean Uninstall-First Setup & Uninstaller (`rustpad/installer/rustpad.nsi`)** — running Setup with an existing **Rustpad** installation (including older pre-rename builds) offers **Reinstall**, **Uninstall**, or **Cancel**, waits for running processes to close, runs the previous uninstaller synchronously (`_?=`) before installing, and asks whether to keep or erase saved tabs and settings in both Setup and standalone Uninstall.

---

## [0.2.0] — Windows 11 Native Desktop Integration

### Added
- **Windows 11 Open With & Default Apps Registration** — single canonical catalog covering all 25+ languages (66 file extensions) registered under `HKCU\Software\Classes\Applications\rustpad.exe\SupportedTypes`, `OpenWithProgids`, `App Paths` (`Win+R → rustpad`), and `Capabilities\FileAssociations` so Rustpad appears cleanly inside **Select an app to open this .txt file** and **Settings → Apps → Default apps** without hijacking existing `UserChoice` defaults.
- **Restored `New → Text Document` & Classic Context Menu** — ownership-safe `.txt\ShellNew` restoration and right-click **Open with Rustpad** menu entry with custom Rustpad icon.
- **Single-Instance Tab Routing** — secondary Explorer launches unminimize and focus the running Rustpad window, preserve multi-file launch order, queue requests until editor hydration completes, deduplicate canonical paths case-insensitively on Windows, resolve symlinks cleanly to target paths, and show clear error toasts for missing/locked/oversized files.
- **Versioned, Crash-Safe Ownership Ledger** — transactional per-user registry ledger (`schema_version: 1`, `in_progress` flag, prior-value snapshots, external-edit restore guard) shared between NSIS hooks and Rust Settings actions. Strictly isolates **installer** vs. **portable** ownership so uninstalling the installer never deletes portable-owned registrations.
- **Windows Integration Diagnostics (`Settings → Windows Integration`)** — live per-component status for App Capabilities, 25+ Open With extensions, right-click menu, **New → Text Document**, and Explorer launch readiness, plus **Open Windows Default Apps**, **Repair / Register** (with explicit confirmation in portable mode), and **Remove** actions.
- **Branded NSIS Installer & Custom Fluent Icon** — transparent multi-resolution Windows 11 icon (`16×16`–`256×256`), Graphite Mica dark sidebar (`164×314` 24-bit BMP), header banner (`150×57` 24-bit BMP), explicit `installerIcon`, and clean per-user upgrade preservation.

### Changed
- **Unified 50 MB On-Disk File Policy** — explicitly defined and enforced consistently across File → Open, drag-and-drop, cold start, and secondary-instance launches with clear user feedback.
- **Auto-Updater Explicitly Off** — surfaced inside **Settings → About** (`Version 0.2.0` · `Auto-updater: Off (offline only)`).

### Safe Rollback / Downgrade Procedure
User settings, open tabs, and recovery snapshots are stored separately from the install directory and remain untouched during upgrades and uninstalls. To roll back to `v0.1.0`, uninstall `Rustpad v0.2.0` (leaving user data intact), download and run `Rustpad_0.1.0_x64-setup.exe` from GitHub Releases, and launch Rustpad to reload your saved session.

---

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
