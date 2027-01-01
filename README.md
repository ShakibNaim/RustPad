<div align="center">

<img src="./docs/rustpad-banner.svg" alt="Rustpad — Lightweight Windows 11 Notepad Alternative" width="100%" />

<br />

# <span style="color:#d97757;">Rust</span>pad

**A fast, quiet, bloat-free, 100% AI-free dark-mode Windows 11 Notepad alternative.**  
Powered by **pure Rust + Slint + `ropey` + `syntect` + `pulldown-cmark`** (zero WebView2, zero Electron).

![Platform](https://img.shields.io/badge/Platform-Windows%2011%20x64-191a1e?style=flat-square&logo=windows11&logoColor=d97757)
![Backend](https://img.shields.io/badge/App-Pure%20Rust%20%2B%20Slint-191a1e?style=flat-square&logo=rust&logoColor=d97757)
![WebView](https://img.shields.io/badge/WebView2%20%2F%20Electron-None-191a1e?style=flat-square)
![Privacy](https://img.shields.io/badge/Telemetry-Zero-191a1e?style=flat-square&color=7eb282)
![AI](https://img.shields.io/badge/AI%20%2F%20Copilot-None-191a1e?style=flat-square&color=d97757)
[![Latest Release](https://img.shields.io/github/v/release/ShakibNaim/RustPad?style=flat-square&color=d97757&label=Release)](https://github.com/ShakibNaim/RustPad/releases/latest)

<br />

**[Download Latest Windows 11 Installer & Portable `.exe`](https://github.com/ShakibNaim/RustPad/releases/latest)** &nbsp;·&nbsp; **[Try Live Web Preview](https://shakibnaim.github.io/RustPad/)**

</div>

---

## Why Rustpad?

Windows 11 Notepad gained helpful features like tabs and Markdown—along with bloat and AI writing prompts many users never asked for. **Rustpad** keeps the immediacy and native workflow of Windows 11 Notepad while removing every distraction:

- **Zero AI / Copilot** — no rewrite buttons, no chatbots, no cloud API calls
- **Zero telemetry** — no analytics, no accounts, no ads, no tracking, 100% offline
- **Zero WebView2 / Electron / Monaco bloat** — single-process pure-Rust Windows 11 desktop binary using **Slint**, **`ropey`**, **`syntect`**, and **`pulldown-cmark`**
- **Graphite Mica Dark only** — `#191a1e` canvas, `#202124` chrome, `#d97757` subtle rust accents, no light mode
- **Safe by design** — atomic temp-file saves with `sync_all`, local crash recovery snapshots, ambiguous-encoding warnings, and strict per-user registry ownership ledger

---

## Which App Is the Primary Product?

This repository contains three clear targets—**`rustpad/` is the shipped Windows 11 product**:

| Directory | Status | Stack | Purpose |
| :--- | :--- | :--- | :--- |
| **`rustpad/`** | **Primary Product (v0.2.2)** | Pure Rust + Slint + `ropey` + `syntect` + `pulldown-cmark` + NSIS | Official Windows 11 desktop releases (`Rustpad_0.2.2_x64-setup.exe` & `Rustpad_0.2.2_x64-portable.exe`). Single-process, zero WebView2. |
| **`src/`** | **Web Preview** | React + TypeScript + CodeMirror 6 | Interactive browser preview deployed to GitHub Pages (`npm run dev` / `npm run build`). |
| **`src-tauri/`** | **Legacy Reference** | Tauri 2 + WebView2 | Earlier desktop generation kept for reference and compatibility tests. Not built for GitHub Releases. |

---

## Feature Overview

| Category | What's Included |
| :--- | :--- |
| **Tabs & Session** | Browser-style draggable tabs, middle-click close, dirty indicators, `Save / Don't Save / Cancel` prompts, right-click context menu (`Close`, `Close Others`, `Close to Right`, `Duplicate`, `Copy File Name`), automatic session restore (content, cursor, selection, scroll, language). |
| **Syntax Highlighting** | **25 formats** lazy-loaded on demand: Plain Text, Rust, TypeScript, TSX, JavaScript, JSX, Python, JSON, TOML, YAML, HTML, CSS/SCSS, SQL, C, C++, C#, Go, Java, Shell/Bash, PowerShell, Markdown, XML, INI/Properties/ENV, Diff/Patch, and Log. |
| **Windows 11 Parity** | `File` / `Edit` / `View` menus, Recent Files, `Save All`, `Revert`, native `Print`, `Time/Date (F5)`, `Go To Line (Ctrl+G)`, `Zoom (Ctrl+±/0)`, `Word Wrap (Alt+Z)`, `Match Bracket (Ctrl+})`, `Unicode Hex Toggle (Alt+X)`, interactive status bar. |
| **Markdown Tools** | Context-sensitive formatting strip that appears **only** when editing Markdown files (Bold, Italic, Strikethrough, Headings H1–H3, Lists, Inline/Block Code, Links, Table inserter, Clear Formatting) + safe React-based **Raw / Formatted** preview. |
| **Encoding & Line Endings** | Exact BOM sniffing and round-trips for `UTF-8`, `UTF-8 BOM`, `UTF-16 LE`, and `ANSI` plus `CRLF`, `LF`, and `CR` (including mixed-EOL detection). Ambiguous legacy bytes are flagged and preserved safely until you pick a decoding. |
| **Find & Replace** | Docked top-right floating bar (`Ctrl+F` / `Ctrl+H`) with Match Case, Whole Word, Regex, cooperative cancellable match counting, nested-quantifier safety guard, and elapsed-time budget. |
| **Reliability & Safety** | Atomic temp-file writes (`create_new(true)` + `sync_all` + `.rustpad.bak` rollback), separate debounced recovery snapshots with monotonic `docGeneration` validation (stale snapshots can never overwrite newer saved files), external file-change detection with **Reload / Keep / Compare**. |
| **Smart Defaults** | Auto line numbers (on for code/markup/config, off for Plain Text/Log), smart spellcheck (off for code/configs/logs), large-file & long-line processing budgets with plain-text fallback. |

---

## Architecture

```text
┌──────────────────────────────────────────────────────────────────────┐
│            Rustpad Desktop App (rustpad/ · Single Process)           │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │  Slint UI (Graphite Mica Dark · Windows 11 Notepad layout)     │  │
│  │  Tabs · File/Edit/View · MD Bar · Status Popovers · Settings   │  │
│  └───────────────────────────┬────────────────────────────────────┘  │
│                              ▼                                       │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │  Pure-Rust Editor Engine                                       │  │
│  │  editor.rs (ropey + syntect) · markdown.rs (pulldown-cmark)    │  │
│  │  file_io.rs (atomic + .bak)  · encoding.rs (BOM/ANSI/EOL)      │  │
│  │  search.rs (ReDoS guard)     · win_integration.rs (HKCU)       │  │
│  └────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

> **Note:** Running `npm run dev` launches the interactive browser preview (`src/`, IndexedDB / File System Access adapter). The shipped Windows 11 executables are built exclusively from **`rustpad/`** by [`.github/workflows/release.yml`](./.github/workflows/release.yml).

---

## Building the Windows App (`rustpad/`)

[`rustpad/`](./rustpad/Cargo.toml) builds **Rustpad** with **Slint (`fluent-dark`) + `ropey` + `syntect` + `pulldown-cmark`**, published as both an **NSIS setup installer** and a **portable `.exe`**:

- **Windows 11 Notepad & gen 1/2 interface**: connected browser-style tabs, `File` / `Edit` / `View` menus with `Recent Files`, interactive status bar popovers, `Save / Don't Save / Cancel` confirmation, and full-page card-based **Settings** view
- **All 25 languages** with lazy viewport highlighting (`syntect`) + plain-text / log line-number defaults
- **Context-sensitive Markdown tools** + safe native block **Preview** (zero HTML injection)
- **Full Windows 11 integration**: embedded custom icon & VersionInfo, per-user installer with **Start Menu shortcut**, **Desktop shortcut**, and **Explorer integration** checkboxes, clean uninstaller, 66 Open With file extensions, Default Apps, `Open with Rustpad` context menu, `New → Text Document`, and single-instance tab forwarding
- **Exact encodings & EOLs** (`UTF-8`, `UTF-8 BOM`, `UTF-16 LE`, `ANSI` + `CRLF`/`LF`/`CR`)
- **Atomic temp/fsync saves**, Find & Replace with ReDoS safety budget, and local session recovery

```bash
# Test and build Rustpad
cargo test --manifest-path rustpad/Cargo.toml
cargo build --release --manifest-path rustpad/Cargo.toml
makensis.exe /INPUTCHARSET UTF8 /DVERSION=0.2.2 rustpad/installer/rustpad.nsi
```

---

## Keyboard Shortcuts

| Shortcut | Action | Shortcut | Action |
| :--- | :--- | :--- | :--- |
| `Ctrl+N` | New Tab | `Ctrl+F` | Find… |
| `Ctrl+O` | Open… | `F3` / `Shift+F3` | Find Next / Previous |
| `Ctrl+S` | Save | `Ctrl+H` | Replace… |
| `Ctrl+Shift+S` | Save As… | `Ctrl+G` | Go To Line… |
| `Ctrl+Alt+S` | Save All | `F5` | Insert Time / Date |
| `Ctrl+W` | Close Tab | `Ctrl+}` | Match Bracket |
| `Ctrl+Tab` / `Ctrl+Shift+Tab` | Next / Previous Tab | `Alt+X` | Unicode Hex Toggle (`2014` ↔ `—`) |
| `Ctrl+P` | Print… | `Alt+Z` | Toggle Word Wrap |
| `Ctrl++` / `Ctrl+-` / `Ctrl+0` | Zoom In / Out / Reset | `Ctrl+,` | Settings |
| `Ctrl+B` / `Ctrl+I` | Bold / Italic (Markdown Raw) | `Ctrl+Z` / `Ctrl+Y` | Undo / Redo |

See [`docs/SHORTCUT_TEST_MATRIX.md`](./docs/SHORTCUT_TEST_MATRIX.md) for the legacy `src-tauri/` / WebView2 interception test checklist.

---

## Security & Privacy Safeguards

- **Canonical path allowlist (`AllowedPaths`)**: Rust commands only read, write, stat, or watch files explicitly approved by the user through native Open / Save As dialogs.
- **Exclusive atomic writes**: Temp files are created with `create_new(true)`, PID + nanosecond nonce, flushed with `sync_all()`, bounded to 50 MB, and rolled back on failure.
- **Least-privilege capabilities**: No unrestricted filesystem scope, no shell execution plugin, no auto-updater, and strict offline Content Security Policy (`connect-src 'self'`).
- **Safe Markdown rendering**: Parsed strictly into React elements (zero `dangerouslySetInnerHTML`), blocking `javascript:`, `data:`, control characters, and protocol-relative (`//`) URLs.
- **ReDoS & memory protection**: Find/Replace blocks nested-quantifier regexes and enforces a 450 ms time budget; drag-and-drop enforces a 50 MB size guard and strips control/path characters from tab titles.

---

## Building & Signing for Windows 11 x64

### Prerequisites
- **Rust** stable (`rustup`, MSVC target `x86_64-pc-windows-msvc`) — for the primary desktop app (`rustpad/`)
- **NSIS** (`makensis.exe`) — for building the Windows 11 installer (`rustpad/installer/rustpad.nsi`)
- **Node.js** 20+ — for the interactive web preview (`src/`) and core unit tests

### Local Development & Verification

```bash
# Primary desktop app (pure Rust + Slint)
cargo test --manifest-path rustpad/Cargo.toml
cargo build --release --manifest-path rustpad/Cargo.toml
makensis.exe /INPUTCHARSET UTF8 /DVERSION=0.2.2 rustpad/installer/rustpad.nsi

# Web preview & shared core unit tests
npm install
npm run test:core
npm run lint
npm run build
```

The desktop executable is output to `rustpad/target/release/rustpad.exe`.

### Automated GitHub Actions Build & Optional Code Signing

[`.github/workflows/release.yml`](./.github/workflows/release.yml) runs automatically on every push to `main` (and on `v*` tags or manual workflow run) to test, build, and publish the **2 latest Windows 11 x64 executables** cleanly tagged as **Latest** on GitHub Releases:

- **`Rustpad_0.2.2_x64-setup.exe`** — Per-user NSIS installer (Start Menu & Desktop shortcut checkboxes, 66 Open With types, Default Apps, `New → Text Document`, right-click menu, single-instance tabs, uninstall-first Reinstall/Uninstall/Cancel flow, and keep/erase user data prompt)
- **`Rustpad_0.2.2_x64-portable.exe`** — Standalone portable executable
- **`SHA256SUMS.txt`** — Checksum manifest

To **Authenticode-sign** both executables (never commit certificates or private keys to Git):

1. Obtain a Windows code-signing certificate (`.pfx`) from a trusted CA (or use a cloud signing service / SignPath for open-source projects).
2. Add these secrets under **GitHub Repository → Settings → Secrets and variables → Actions**:
   - `WINDOWS_CERTIFICATE` — Base64-encoded `.pfx` certificate
   - `WINDOWS_CERTIFICATE_PASSWORD` — Certificate password
3. Push updates to `main` (or push tag `v0.2.2`). The workflow builds, optionally signs when those secrets are configured, and updates the **Latest** GitHub Release automatically.

### Live Web Preview (GitHub Pages) & Search Metadata

[`.github/workflows/pages.yml`](./.github/workflows/pages.yml) automatically builds and deploys the interactive web preview, social share card (`og-image.png`), `robots.txt`, and `sitemap.xml` to `https://shakibnaim.github.io/RustPad/` on every push to `main`.

- **GitHub Pages:** In **Repository → Settings → Pages**, set **Source** to **GitHub Actions** once.
- **Google Search Console:** Add `https://shakibnaim.github.io/RustPad/` as a URL prefix property, submit `sitemap.xml`, and click **Request Indexing**.

---

## Documentation

- [`docs/BENCHMARKS.md`](./docs/BENCHMARKS.md) — Repeatable Windows 11 release benchmark matrix (`1 KB` to `50 MB`)
- [`docs/SHORTCUT_TEST_MATRIX.md`](./docs/SHORTCUT_TEST_MATRIX.md) — WebView2 keyboard shortcut test matrix

---

## Author

Created by **Naibur Shakib**.

## License

[Apache-2.0](./LICENSE) — Copyright 2026-2027 Naibur Shakib.
